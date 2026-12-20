import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { createMonitor, getMonitor, listMonitors, updateMonitor } from '../api/monitors.js';
import { getApiError } from '../api/client.js';
import {
  INTERVAL_OPTIONS,
  changedFields,
  splitApiError,
  toMonitorBody,
  toMonitorFormValues,
  validateMonitor,
} from '../utils/validation.js';
import Alert from '../components/Alert.jsx';
import BackLink from '../components/BackLink.jsx';
import Button from '../components/Button.jsx';
import ErrorState from '../components/ErrorState.jsx';
import FormField from '../components/FormField.jsx';
import IntervalPicker from '../components/IntervalPicker.jsx';
import Loading from '../components/Loading.jsx';

const MONITOR_LIMIT = 10;
const FIELDS = ['name', 'url', 'intervalMinutes', 'timeoutSeconds', 'expectedStatusCode'];
// UI.md 4.4 gives this sentence for UNSAFE_URL. The other UNSAFE_URL case
// (a username or password in the URL) is caught before sending.
const UNSAFE_URL_MESSAGE = 'This URL points to a private network address, which Pulse cannot check.';
// Defaults match the Monitor model (API.md 3.3).
const EMPTY_VALUES = { name: '', url: '', intervalMinutes: 5, timeoutSeconds: '10', expectedStatusCode: '' };

// One form for /monitors/new and /monitors/:id/edit (task 7.4). The key
// makes a different id a fresh form, so no state leaks between monitors.
export default function MonitorFormPage() {
  const { id } = useParams();
  return <MonitorForm key={id ?? 'new'} id={id} />;
}

// Edit needs the monitor to fill the form. Add only wants the monitor count
// for the "6 of 10 monitors used" line, so a failure there is ignored.
function useFormSource(id) {
  const [source, setSource] = useState({ status: 'loading', monitor: null, count: null, error: null });

  const load = useCallback(async () => {
    setSource({ status: 'loading', monitor: null, count: null, error: null });
    if (id) {
      try {
        const { monitor } = await getMonitor(id);
        return { status: 'ready', monitor, count: null, error: null };
      } catch (error) {
        return { status: 'error', monitor: null, count: null, error: getApiError(error) };
      }
    }
    try {
      const { monitors } = await listMonitors();
      return { status: 'ready', monitor: null, count: monitors.length, error: null };
    } catch {
      return { status: 'ready', monitor: null, count: null, error: null };
    }
  }, [id]);

  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let isCurrent = true;
    load().then((next) => {
      if (isCurrent) setSource(next);
    });
    return () => {
      isCurrent = false;
    };
  }, [load, attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { ...source, retry };
}

function MonitorForm({ id }) {
  const isEdit = Boolean(id);
  const source = useFormSource(id);

  const monitorName = source.monitor?.name;
  useEffect(() => {
    if (!isEdit) document.title = 'Add monitor · Pulse';
    else document.title = monitorName ? `Edit ${monitorName} · Pulse` : 'Edit monitor · Pulse';
  }, [isEdit, monitorName]);

  const backTo = isEdit ? `/monitors/${id}` : '/';
  const backLabel = isEdit ? 'Back to monitor' : 'All monitors';

  let intro = null;
  if (!isEdit) {
    intro = 'Pulse checks the URL on your schedule and records every result.';
    if (source.count !== null) intro += ` ${source.count} of ${MONITOR_LIMIT} monitors used.`;
  }

  let content;
  if (source.status === 'loading') {
    content = <Loading />;
  } else if (source.status === 'error') {
    const isNotFound = source.error.code === 'NOT_FOUND';
    content = (
      <ErrorState message={source.error.message} onRetry={isNotFound ? undefined : source.retry} />
    );
  } else {
    content = (
      <MonitorFormCard
        monitor={source.monitor}
        initialValues={source.monitor ? toMonitorFormValues(source.monitor) : EMPTY_VALUES}
        cancelTo={backTo}
      />
    );
  }

  return (
    <main className="mx-auto flex max-w-[600px] flex-col gap-6 px-5 pt-10 pb-16 sm:px-6">
      <BackLink to={backTo}>{backLabel}</BackLink>
      <div>
        <h1 className="text-[28px] font-bold tracking-[-0.02em]">{isEdit ? 'Edit monitor' : 'Add monitor'}</h1>
        {intro && <p className="mt-2 text-text-muted">{intro}</p>}
      </div>
      {content}
    </main>
  );
}

// The card itself. monitor is null when adding.
function MonitorFormCard({ monitor, initialValues, cancelTo }) {
  const navigate = useNavigate();
  const [values, setValues] = useState(initialValues);
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  function setField(name, value) {
    setValues((current) => ({ ...current, [name]: value }));
    setFieldErrors((current) => ({ ...current, [name]: undefined }));
  }

  function handleChange(event) {
    setField(event.target.name, event.target.value);
  }

  function showApiError(error) {
    const apiError = getApiError(error);
    if (apiError.code === 'UNSAFE_URL') {
      setFieldErrors({ url: UNSAFE_URL_MESSAGE });
      setFormError(null);
      return;
    }
    // MONITOR_LIMIT_REACHED, NOT_FOUND and network errors have no details,
    // so they land in the Alert at the top of the form (UI.md 4.4).
    const split = splitApiError(apiError, FIELDS);
    setFieldErrors(split.fieldErrors);
    setFormError(split.formError);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (isSubmitting) return;

    const errors = validateMonitor(values);
    setFieldErrors(errors);
    setFormError(null);
    if (Object.keys(errors).length > 0) return;

    const body = toMonitorBody(values);
    let request;
    if (monitor) {
      const changes = changedFields(body, monitor);
      // PATCH needs at least one field, and an unchanged form has nothing to
      // save, so just go back.
      if (Object.keys(changes).length === 0) {
        navigate(cancelTo);
        return;
      }
      request = () => updateMonitor(monitor.id, changes);
    } else {
      request = () => createMonitor(body);
    }

    setIsSubmitting(true);
    try {
      const { monitor: saved } = await request();
      // replace: Back from the detail page should not reopen a sent form.
      navigate(`/monitors/${saved.id}`, { replace: true });
    } catch (error) {
      showApiError(error);
      setIsSubmitting(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="flex flex-col gap-6 rounded-xl border border-border bg-surface p-7"
    >
      {formError && <Alert>{formError}</Alert>}
      <FormField
        id="name"
        name="name"
        type="text"
        label="Name"
        autoComplete="off"
        value={values.name}
        onChange={handleChange}
        error={fieldErrors.name}
      />
      <FormField
        id="url"
        name="url"
        type="url"
        label="URL"
        autoComplete="off"
        spellCheck="false"
        placeholder="https://"
        inputClassName="font-mono"
        value={values.url}
        onChange={handleChange}
        error={fieldErrors.url}
      />
      <IntervalPicker
        name="intervalMinutes"
        options={INTERVAL_OPTIONS}
        value={values.intervalMinutes}
        onChange={(minutes) => setField('intervalMinutes', minutes)}
        error={fieldErrors.intervalMinutes}
      />
      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
        {/* Text inputs with a numeric keyboard instead of type="number":
            number inputs accept "1e1" and silently drop invalid text. */}
        <FormField
          id="timeoutSeconds"
          name="timeoutSeconds"
          type="text"
          inputMode="numeric"
          label="Timeout"
          suffix="seconds"
          helper="1 to 30 seconds"
          value={values.timeoutSeconds}
          onChange={handleChange}
          error={fieldErrors.timeoutSeconds}
        />
        <FormField
          id="expectedStatusCode"
          name="expectedStatusCode"
          type="text"
          inputMode="numeric"
          label="Expected status code"
          optional
          placeholder="Any 200 to 399"
          helper="Leave empty to accept any success or redirect"
          value={values.expectedStatusCode}
          onChange={handleChange}
          error={fieldErrors.expectedStatusCode}
        />
      </div>
      <div className="flex flex-wrap justify-end gap-3 border-t border-divider pt-6">
        <Button variant="secondary" to={cancelTo}>
          Cancel
        </Button>
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? 'Saving...' : monitor ? 'Save changes' : 'Create monitor'}
        </Button>
      </div>
    </form>
  );
}
