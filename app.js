const DEFAULT_CONFIG = {
  appName: 'RozTasks',
  logoUrl: '',
  serverUrl: '',
  siteInfo: 'Complete tasks & earn rewards',
  welcomeBonus: 5000,
};

const DEFAULT_TASKS = [
  { id: 'daily_checkin', title: 'Daily Check-In', reward: 100 },
  { id: 'watch_promo', title: 'Watch Promo Video', reward: 250 },
  { id: 'invite_friend', title: 'Invite a Friend', reward: 500 },
];

function getConfig() {
  return { ...DEFAULT_CONFIG, ...JSON.parse(localStorage.getItem('rt_config') || '{}') };
}

function saveConfig(cfg) {
  localStorage.setItem('rt_config', JSON.stringify(cfg));
}

function getUsers() {
  return JSON.parse(localStorage.getItem('rt_users') || '{}');
}

function saveUsers(users) {
  localStorage.setItem('rt_users', JSON.stringify(users));
}

function getCurrentUser() {
  return localStorage.getItem('rt_current_user');
}

function applyBranding() {
  const cfg = getConfig();
  document.title = cfg.appName;
  document.getElementById('appName').textContent = cfg.appName;
  document.getElementById('siteTagline').textContent = cfg.siteInfo;
  if (cfg.logoUrl) {
    document.getElementById('appLogo').src = cfg.logoUrl;
  }
}

async function apiRequest(path, options = {}) {
  const { serverUrl } = getConfig();
  if (!serverUrl) return null;
  const url = `${serverUrl.replace(/\/$/, '')}${path}`;
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  });
  if (!res.ok) throw new Error(`Server error: ${res.status}`);
  return res.json();
}

let toastTimer = null;
function showToast(message) {
  const toast = document.getElementById('toast');
  if (!toast) return;
  toast.textContent = message;
  toast.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.add('hidden'), 2600);
}

function animateBalance(el, targetValue) {
  const startValue = Number(el.dataset.value || 0);
  const duration = 500;
  const startTime = performance.now();

  function step(now) {
    const progress = Math.min((now - startTime) / duration, 1);
    const eased = 1 - Math.pow(1 - progress, 3);
    const current = Math.round(startValue + (targetValue - startValue) * eased);
    el.textContent = current.toLocaleString();
    if (progress < 1) {
      requestAnimationFrame(step);
    } else {
      el.dataset.value = String(targetValue);
    }
  }
  requestAnimationFrame(step);
}

function renderDashboard() {
  const username = getCurrentUser();
  const authView = document.getElementById('authView');
  const dashView = document.getElementById('dashboardView');

  if (!username) {
    authView.classList.remove('hidden');
    dashView.classList.add('hidden');
    return;
  }

  authView.classList.add('hidden');
  dashView.classList.remove('hidden');

  const users = getUsers();
  const user = users[username];
  document.getElementById('userBadge').textContent = username;
  animateBalance(document.getElementById('balanceAmount'), user.balance);

  const taskList = document.getElementById('taskList');
  taskList.innerHTML = '';
  DEFAULT_TASKS.forEach((task) => {
    const done = user.completedTasks.includes(task.id);
    const row = document.createElement('div');
    row.className = 'task-item';
    row.innerHTML = `
      <div>
        <strong>${task.title}</strong>
        <div class="muted">+${task.reward}</div>
      </div>
      <button ${done ? 'disabled' : ''}>${done ? 'Claimed' : 'Claim'}</button>
    `;
    row.querySelector('button').addEventListener('click', () => claimTask(task));
    taskList.appendChild(row);
  });

  const historyList = document.getElementById('historyList');
  historyList.innerHTML = '';
  user.history.slice(0, 10).forEach((item) => {
    const li = document.createElement('li');
    li.innerHTML = `<span>${item.label}</span><strong>+${item.amount.toLocaleString()}</strong>`;
    historyList.appendChild(li);
  });
}

async function claimTask(task) {
  const username = getCurrentUser();
  const users = getUsers();
  const user = users[username];
  if (user.completedTasks.includes(task.id)) return;

  try {
    await apiRequest('/tasks/claim', {
      method: 'POST',
      body: JSON.stringify({ username, taskId: task.id, reward: task.reward }),
    });
  } catch (_) {
    // Fallback to local state if server is not configured or unreachable
  }

  user.completedTasks.push(task.id);
  user.balance += task.reward;
  user.history.unshift({ label: task.title, amount: task.reward });
  saveUsers(users);
  renderDashboard();
}

document.getElementById('authForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const username = document.getElementById('usernameInput').value.trim();
  const password = document.getElementById('passwordInput').value;
  const statusEl = document.getElementById('authStatus');
  const cfg = getConfig();

  try {
    const remote = await apiRequest('/auth/signin', {
      method: 'POST',
      body: JSON.stringify({ username, password, welcomeBonus: cfg.welcomeBonus }),
    });
    if (remote && typeof remote.balance === 'number') {
      const users = getUsers();
      users[username] = {
        balance: remote.balance,
        completedTasks: remote.completedTasks || [],
        history: remote.history || [{ label: 'Server Sync', amount: remote.balance }],
      };
      saveUsers(users);
    }
  } catch (err) {
    statusEl.textContent = 'Using local mode (server unreachable or not set).';
  }

  const users = getUsers();
  if (!users[username]) {
    users[username] = {
      balance: Number(cfg.welcomeBonus) || 5000,
      completedTasks: [],
      history: [{ label: 'Welcome Bonus', amount: Number(cfg.welcomeBonus) || 5000 }],
    };
    saveUsers(users);
  }

  localStorage.setItem('rt_current_user', username);
  renderDashboard();
});

document.getElementById('logoutBtn').addEventListener('click', () => {
  localStorage.removeItem('rt_current_user');
  renderDashboard();
});

document.getElementById('refreshBalanceBtn').addEventListener('click', async () => {
  const username = getCurrentUser();
  if (!username) return;
  try {
    const remote = await apiRequest(`/users/${encodeURIComponent(username)}/balance`);
    if (remote && typeof remote.balance === 'number') {
      const users = getUsers();
      users[username].balance = remote.balance;
      saveUsers(users);
      renderDashboard();
    }
  } catch (err) {
    showToast(err.message);
  }
});

const settingsModal = document.getElementById('settingsModal');
document.getElementById('settingsBtn').addEventListener('click', () => {
  const cfg = getConfig();
  document.getElementById('cfgAppName').value = cfg.appName;
  document.getElementById('cfgLogoUrl').value = cfg.logoUrl;
  document.getElementById('cfgServerUrl').value = cfg.serverUrl;
  document.getElementById('cfgSiteInfo').value = cfg.siteInfo;
  document.getElementById('cfgWelcomeBonus').value = cfg.welcomeBonus;
  settingsModal.classList.remove('hidden');
});

document.getElementById('closeSettingsBtn').addEventListener('click', () => {
  settingsModal.classList.add('hidden');
});

document.getElementById('settingsForm').addEventListener('submit', (e) => {
  e.preventDefault();
  saveConfig({
    appName: document.getElementById('cfgAppName').value.trim() || DEFAULT_CONFIG.appName,
    logoUrl: document.getElementById('cfgLogoUrl').value.trim(),
    serverUrl: document.getElementById('cfgServerUrl').value.trim(),
    siteInfo: document.getElementById('cfgSiteInfo').value.trim() || DEFAULT_CONFIG.siteInfo,
    welcomeBonus: Number(document.getElementById('cfgWelcomeBonus').value) || 5000,
  });
  applyBranding();
  settingsModal.classList.add('hidden');
});

applyBranding();
renderDashboard();
