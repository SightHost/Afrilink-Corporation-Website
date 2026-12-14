// @ts-check
// DOM helper for leaving the site with a POST (PayFast's process URL). The
// hidden fields are built here, inside src/ui, so pages never create raw
// form controls (AD-21 guard).

/**
 * Build a hidden form with these fields, attach it and submit it.
 * @param {string} action
 * @param {Iterable<[string, string]>} fields
 */
export function postHiddenForm(action, fields) {
  const form = document.createElement('form');
  form.method = 'POST';
  form.action = action;
  for (const [name, value] of fields) {
    const input = document.createElement('input');
    input.type = 'hidden';
    input.name = name;
    input.value = value;
    form.appendChild(input);
  }
  document.body.appendChild(form);
  form.submit();
}
