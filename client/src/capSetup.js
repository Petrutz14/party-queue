import wasmUrl from 'capjs-core/hashwx.wasm?url';

// The widget reads these as it loads, so import this file first.
// Our copy of the WebAssembly keeps the check working at parties without internet.
window.CAP_CUSTOM_HASHWX_URL = wasmUrl;
// We never use the SHA-256 solver, but the widget downloads one from a CDN unless this is set.
window.CAP_CUSTOM_WASM_URL = wasmUrl;
// Otherwise the widget's credit link passes on the page address, which contains the room code.
window.CAP_DISABLE_WIDGET_REF = true;
const nonce = document.querySelector('meta[property="csp-nonce"]')?.nonce;
window.CAP_SCRIPT_NONCE = nonce;
window.CAP_CSS_NONCE = nonce;
