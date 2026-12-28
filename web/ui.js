export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[c]);
export const icon = name => '<svg aria-hidden="true" class="icon"><use href="/icons.svg#'+name+'"/></svg>';
export const btn = (action, symbol, name, cls='') => '<button class="iconBtn '+cls+'" data-do="'+action+'" aria-label="'+esc(name)+'" title="'+esc(name)+'">'+icon(symbol)+'</button>';
export const empty = (symbol, message) => '<div class="empty">'+icon(symbol)+'<p>'+esc(message)+'</p></div>';
