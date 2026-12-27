import { worldPreview } from '../index.js';
import { loadCode } from '../../core/load-code.js';

if (worldPreview(location)) {
  const notice = document.getElementById('notice');
  notice.textContent = 'Rota hazırlanıyor…';
  try {
    const { start } = await loadCode(() => import('./demo.js'));
    await start();
    notice.hidden = true;
  } catch (e) {
    notice.textContent = 'Rota deneyi açılamadı. Sayfayı yeniden yükleyin.';
    console.error(e);
  }
}
