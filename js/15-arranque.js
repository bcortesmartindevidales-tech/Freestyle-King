fetch("preguntas.json")
  .then(r => r.json())
  .then(data => { allQuestions = Array.isArray(data) ? data : []; })
  .catch(() => { allQuestions = []; })
  .finally(() => { bootApp(); });
