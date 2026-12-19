// Checks one part of the request (`body` or `query`) against a Zod schema
// before the controller runs. A failure goes to errorHandler, which turns the
// ZodError into 400 VALIDATION_ERROR with field details.
function validate(schema, source = 'body') {
  return (req, res, next) => {
    // Express 5 leaves req.body undefined when no body is sent. Treating that
    // as {} gives one "is required" detail per field instead of a single
    // confusing error about the whole body.
    const result = schema.safeParse(req[source] ?? {});
    if (!result.success) return next(result.error);

    // Hand the controller the parsed data (trimmed, lowercased, defaults
    // filled in), not the raw input.
    if (source === 'query') {
      // In Express 5 req.query is a getter with no setter, so plain assignment
      // does not stick. Defining an own property on this request shadows it.
      Object.defineProperty(req, 'query', { value: result.data, enumerable: true });
    } else {
      req[source] = result.data;
    }
    return next();
  };
}

module.exports = { validate };
