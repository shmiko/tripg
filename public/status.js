const button = document.querySelector('button');
const title = document.querySelector('h1');
const message = document.querySelector('#message');
const statusCode = document.querySelector('#status');
const duration = document.querySelector('#duration');

async function check() {
  button.disabled = true;
  document.body.dataset.state = 'checking';
  title.textContent = 'Checking connection…';
  message.textContent = 'Requesting a response from the health endpoint.';
  statusCode.textContent = duration.textContent = '—';
  const start = performance.now();
  try {
    const response = await fetch('./health', {
      cache: 'no-store', signal: AbortSignal.timeout(8000)
    });
    statusCode.textContent = String(response.status);
    if (response.status !== 200 || (await response.json())?.status !== 'ok') {
      throw new Error('Unexpected response');
    }
    document.body.dataset.state = 'online';
    title.textContent = 'Server online';
    message.textContent = 'The Node.js app responded to the health check.';
  } catch {
    document.body.dataset.state = 'error';
    title.textContent = 'Check failed';
    message.textContent = 'Check the application URL and server logs, then try again.';
  } finally {
    duration.textContent = Math.round(performance.now() - start) + ' ms';
    button.disabled = false;
  }
}
button.addEventListener('click', check);
check();
