const app = document.getElementById('app');

if (!app) {
  throw new Error('Missing #app root element');
}

app.textContent = '发条工坊 · Conveyor Mini';
