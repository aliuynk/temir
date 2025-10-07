export function mount(selector: string, options: { manifestUrl: string }) {
  const el = document.querySelector(selector);
  if (!el) throw new Error(`mount target not found: ${selector}`);
  const iframe = document.createElement('iframe');
  iframe.src = `/embed?manifest=${encodeURIComponent(options.manifestUrl)}`;
  iframe.style.width = '100%';
  iframe.style.border = '0';
  iframe.style.minHeight = '600px';
  el.appendChild(iframe);
}


