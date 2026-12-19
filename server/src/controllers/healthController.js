// Deliberately does not touch the database: the hosting platform and the
// keep-awake ping only need to know the process is up and answering.
function getHealth(req, res) {
  res.json({ status: 'ok' });
}

module.exports = { getHealth };
