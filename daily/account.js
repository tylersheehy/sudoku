/* Daily puzzles page: signing in, the leaderboard name, and deleting the account. The requests themselves are made
   by background/account.js. Needs save-data.js and cloud.js. */
(() => {
'use strict';

const $ = (s) => document.querySelector(s);
const status = $('#accountStatus'), nameDialog = $('#nameDialog'), nameInput = $('#nameInput'), nameError = $('#nameError');
const deleteDialog = $('#deleteDialog');
const OFFLINE = 'The server could not be reached. Try again later.';

const PROMISE = 'Only an account number is taken from Google, never your name or email address.';
const TEXTS = {
  out: `Sign in with Google to compare daily times and carry your games between computers. ${PROMISE} `
    + 'If you have signed in before, the scores and statistics from your account replace the ones on this computer.',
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
    actions.firstElementChild.setAttribute('aria-describedby', 'accountText');
  }
  for (const b of actions.children) b.setAttribute('aria-disabled', String(busy));
  $('#account').hidden = false;
}

const FAILED = {
  signIn: (err) => (err.reason === 'cancelled' ? 'Sign-in was cancelled.' : err.reason === 'google' ? 'Google sign-in did not work. Try again later.' : OFFLINE),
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

chrome.storage?.onChanged.addListener((changes) => { if (changes[SAVE_KEYS.account]) show(); });
show();
})();
