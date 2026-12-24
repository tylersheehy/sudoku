/* Shared by the home, Ranked, Daily puzzle and Settings pages: the account button at the top, and its windows for signing in,
   the leaderboard name and deleting the account. Everyone starts as a guest. The requests themselves are made by
   background/account.js. Any button marked data-open-account opens the window. Needs save-data.js, cloud.js and
   dialogs.js. */
(() => {
'use strict';

document.body.insertAdjacentHTML('beforeend', `
<dialog class="menu wide" id="accountDialog" closedby="any" aria-labelledby="accountTitle">
  <form method="dialog">
    <h1 id="accountTitle"></h1>
    <p id="accountText"></p>
    <p class="small" id="accountNote">If you have signed in before, the scores and statistics from your account replace the ones on this computer. Only an account number is taken from Google, never your name or email address.</p>
    <div class="account-actions" id="accountActions"></div>
    <p class="account-status" id="accountStatus" role="status"></p>
    <button value="" class="menu-cancel" id="accountClose"></button>
  </form>
</dialog>

<dialog class="menu wide" id="nameDialog" aria-labelledby="nameTitle">
  <form method="dialog" id="nameForm">
    <h1 id="nameTitle">Your leaderboard name</h1>
    <p id="nameHelp">Everyone can see it, so don't use your real name. 3 to 20 English letters, digits, spaces, _ or -. You can change it once a day.</p>
    <label for="nameInput">Name</label>
    <input id="nameInput" name="nickname" required minlength="3" maxlength="20" pattern="[A-Za-z0-9_\\-]([A-Za-z0-9 _\\-]*[A-Za-z0-9_\\-])?"
      autocomplete="off" autocapitalize="none" spellcheck="false" enterkeyhint="done" aria-describedby="nameHelp nameError" autofocus>
    <p class="problem" id="nameError" role="alert"></p>
    <button type="submit" class="btn primary">Save name</button>
    <button type="button" class="menu-cancel" data-close>Cancel</button>
  </form>
</dialog>

<dialog class="menu wide" id="deleteDialog" aria-labelledby="deleteTitle" aria-describedby="deleteHelp">
  <form method="dialog">
    <h1 id="deleteTitle">Delete your account?</h1>
    <p id="deleteHelp">This removes your name, your rank, your leaderboard times and your synced games from the server for good. Games and scores on this computer stay.</p>
    <button value="" class="btn" autofocus>Keep my account</button>
    <button value="delete" class="btn danger">Delete my account</button>
  </form>
</dialog>`);

const $ = (s) => document.querySelector(s);
const accountDialog = $('#accountDialog');
const status = $('#accountStatus'), nameDialog = $('#nameDialog'), nameInput = $('#nameInput'), nameError = $('#nameError');
const deleteDialog = $('#deleteDialog');
const OFFLINE = 'The server could not be reached. Try again later.';

const TEXTS = {
  out: 'Play ranked games, compare your times with other players, and carry your games between computers.',
  expired: 'You have been signed out because it has been a while. Sign in again to keep syncing. Your games are still here.',
};

function button(label, act, primary = false) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = primary ? 'btn primary' : 'btn';
  b.textContent = label;
  b.dataset.act = act;
  return b;
}
let busy = false;
async function show() {
  const account = await storeGet(SAVE_KEYS.account) || {};
  const signedIn = !!account.token;
  $('#accountText').textContent = !signedIn ? TEXTS[account.expired ? 'expired' : 'out']
    : account.nickname ? `Signed in. Your leaderboard name is ${account.nickname}.`
    : 'Signed in, and your games are synced. Choose a name to appear on the leaderboard.';
  const actions = $('#accountActions');
  const name = actions.querySelector('[data-act="name"]');
  // Keep the dialog opener alive when the name or session token changes.
  if (!actions.childElementCount || signedIn !== !!name) {
    const moveFocus = actions.contains(document.activeElement);
    actions.replaceChildren(...(signedIn
      ? [button('', 'name'), button('Sign out', 'signOut'), button('Delete my account', 'delete')]
      : [button('Sign in with Google', 'signIn', true)]));
    if (moveFocus) actions.firstElementChild.focus();
  }
  if (signedIn) {
    const opener = actions.firstElementChild;
    opener.textContent = account.nickname ? 'Change name' : 'Choose a name';
    opener.classList.toggle('primary', !account.nickname);
    opener.setAttribute('aria-haspopup', 'dialog');
    actions.lastElementChild.setAttribute('aria-haspopup', 'dialog');
  } else {
    actions.firstElementChild.setAttribute('aria-describedby', 'accountText accountNote');
  }
  for (const b of actions.children) b.setAttribute('aria-disabled', String(busy));
  $('#accountNote').hidden = signedIn || !!account.expired;
  $('#accountTitle').textContent = signedIn ? 'Your account' : 'Sign in';
  $('#accountClose').textContent = signedIn ? 'Close' : 'Keep playing as a guest';
  const topButton = $('.account-btn');
  if (topButton) { // not on the Settings page, which shows the account itself
    topButton.textContent = signedIn ? account.nickname || 'Your account' : 'Sign in';
    topButton.classList.toggle('primary', !signedIn);
    if (account.nickname && signedIn) topButton.setAttribute('aria-label', `Your account, ${account.nickname}`);
    else topButton.removeAttribute('aria-label');
  }
  // Only on the home page, and only on the Daily puzzle page.
  const guest = $('#guest'), boardHint = $('#boardHint');
  if (guest) {
    guest.hidden = signedIn;
    guest.textContent = account.expired ? 'Signed out. Syncing has stopped.' : 'Playing as a guest';
  }
  if (boardHint) boardHint.hidden = signedIn;
}

const hasChromeAuth = typeof chrome !== 'undefined' && !!chrome?.identity;
const FAILED = {
  signIn: (err) => (err.reason === 'cancelled' ? 'Sign-in was cancelled.'
    : err.reason === 'google' ? (hasChromeAuth ? 'Google sign-in did not work. Try again later.' : 'Google sign-in is not configured for the standalone web app yet.')
    : OFFLINE),
  signOut: () => 'Signing out did not work. Try again.',
  deleteAccount: (err) => (err.status === 401 ? 'Sign in again first, then delete your account.' : 'Your account was not deleted. ' + OFFLINE),
};
async function run(command, message, done) {
  busy = true;
  for (const b of $('#accountActions').children) b.setAttribute('aria-disabled', 'true');
  status.textContent = message;
  try {
    await askCloud(command);
    status.textContent = done;
  } catch (err) {
    status.textContent = FAILED[command](err);
  }
  busy = false;
  await show();
}

for (const b of document.querySelectorAll('[data-open-account]')) {
  b.addEventListener('click', () => {
    if (!busy) status.textContent = '';
    accountDialog.showModal();
  });
}
enableLightDismiss(accountDialog);

$('#accountActions').addEventListener('click', (e) => {
  if (busy) return;
  const act = e.target.closest('button')?.dataset.act;
  if (act === 'signIn') run('signIn', 'Waiting for Google…', 'You are signed in.');
  else if (act === 'signOut') run('signOut', 'Signing out…', 'You are signed out. Your games are still on this computer.');
  else if (act === 'delete') deleteDialog.showModal();
  else if (act === 'name') openName();
});
deleteDialog.addEventListener('close', () => {
  if (deleteDialog.returnValue === 'delete') run('deleteAccount', 'Deleting your account…', 'Your account was deleted.');
  deleteDialog.returnValue = '';
});

/* ---------- Name ---------- */
async function openName() {
  nameInput.value = (await storeGet(SAVE_KEYS.account))?.nickname || '';
  problem('');
  nameDialog.showModal();
}
function problem(text) {
  nameError.textContent = text;
  nameInput.setAttribute('aria-invalid', String(!!text));
}
nameInput.addEventListener('input', () => problem(''));
$('#nameForm').noValidate = true; // the messages below are shown in the window instead
$('#nameForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  nameInput.value = nameInput.value.trim();
  if (!nameInput.checkValidity()) {
    problem('Use 3 to 20 English letters, digits, spaces, _ or -.');
    nameInput.focus();
    return;
  }
  e.submitter.disabled = true;
  try {
    await askCloud('nickname', { nickname: nameInput.value });
    status.textContent = 'Your name was saved.';
    nameDialog.close();
  } catch (err) {
    problem(err.status === 409 ? 'Someone else has that name. Try another.'
      : err.status === 400 ? 'That name is not allowed. Try another.'
      : err.reason === 'one change per day' ? 'You can change your name once a day. Try again tomorrow.'
      : err.status === 401 ? 'You have been signed out. Close this window and sign in again.' : OFFLINE);
    nameInput.focus();
  }
  e.submitter.disabled = false;
});
$('[data-close]').addEventListener('click', () => nameDialog.close());

onStoreChanged((changes) => { if (changes[SAVE_KEYS.account]) show(); });
show();
})();
