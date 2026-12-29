const $ = selector => document.querySelector(selector);
const download = $('#download'), cancel = $('#cancel'), enter = $('#enter'), bar = $('progress');
const bridge = window.singers;
download.onclick = () => bridge.install('all', 'online');
cancel.onclick = () => bridge.cancel();
enter.onclick = () => bridge.enter();
for (const button of document.querySelectorAll('.pick')) {
  button.onclick = () => bridge.install(button.dataset.id, 'files');
}

bridge.watch(({available, options, active, progress, source, busy, error, manage, changed}) => {
  let megabytes = 0;
  for (const [id,bank] of Object.entries(options)) {
    const ready = available.includes(id);
    const row = $('#'+id);
    row.querySelector('button').hidden = ready;
    row.querySelector('button').disabled = busy;
    row.querySelector('.done').hidden = !ready;
    row.querySelector('.meter').textContent = ready ? 'Installed' : active === id ? 'Installing…' : bank.mb+' MB';
    if (!ready) megabytes += bank.mb;
  }
  $('#title').textContent = !megabytes ? 'Your singers are ready' : manage ? 'Manage singers' : 'Set up your singers';
  if (!megabytes) {
    $('#guide').textContent = 'You can make songs and videos offline. Your voices stay on this computer between updates.';
  }
  download.disabled = busy;
  download.hidden = busy || !megabytes;
  download.textContent = (error ? 'Retry download' : 'Download singers')+' · '+megabytes+' MB';
  cancel.hidden = !busy || !active;
  enter.hidden = busy || !available.length;
  enter.textContent = manage ? (changed ? 'Return to Ditty' : 'Done') : (megabytes ? 'Continue with installed singers' : 'Open Ditty');
  bar.hidden = !busy || !active;
  if (progress) bar.value = progress.received / progress.total;
  else bar.removeAttribute('value');
  let status = manage && changed ? 'Your new singers are ready. Return to your draft to try them.' : '';
  if (active) {
    const label = options[active].label;
    const verb = source === 'files' ? 'Reading' : 'Downloading';
    status = progress ? progress.received === progress.total ? 'Verifying '+label+'…' :
      verb+' '+label+' · '+Math.round(100*progress.received/progress.total)+'%' : 'Preparing '+label+'…';
  }
  $('#message').textContent = !busy && error ? error : status;
  $('#message').classList.toggle('failed', Boolean(!busy && error));
});
