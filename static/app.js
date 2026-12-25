const job = document.querySelector('#job');
function syncExperience() {
  document.querySelectorAll('input[type="number"]').forEach(input => {
    input.required = Boolean(job.value.trim());
  });
}
job?.addEventListener('input', syncExperience);
document.querySelector('#sample')?.addEventListener('click', () => {
  if (document.querySelector('#pdf').files.length ||
      [...document.querySelectorAll('[data-example]')].some(el => el.value)) {
    if (!window.confirm('Replace the current form with the sample?')) return;
  }
  document.querySelector('#pdf').value = '';
  document.querySelectorAll('[data-example]').forEach(el => el.value = el.dataset.example);
  syncExperience();
  job.form.requestSubmit();
});
document.querySelector('#print')?.addEventListener('click', () => window.print());
