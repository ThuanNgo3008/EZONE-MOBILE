/* Standalone visual fixtures. No network, storage, authentication or API code. */
(() => {
  'use strict';
  const $ = selector => document.querySelector(selector);
  const matching = ['Searching', 'Candidate reserved', 'Ready confirmation', 'Waiting for partner', 'Match success', 'Network recovery'];
  const reveal = ['Anonymous / eligibility', 'Consent confirmation', 'Waiting for consent', 'Mutual reveal animation', 'Authorized identity', 'Revealed chat'];
  const chat = ['Chat room list', 'Anonymous chat', 'Closed room history', 'Room details', 'Report user', 'Unmatch confirmation', 'Revealed chat', 'Safety warning', 'Temporary restriction', 'Appeal information', 'Voice / video call', 'Media / location sharing'];
  // All fixtures are invented. Disclosure is limited to the reviewed display-name/avatar proposal.
  const identity = {you: 'Robin', partner: 'Sage'};
  const rooms = [
    {id: 'connection-a', label: 'Anonymous Panda', myRole: 'User1', status: 'Active', date: '12 November'},
    {id: 'connection-b', label: 'Anonymous Fox', myRole: 'User2', status: 'Active', date: '11 November'},
    {id: 'connection-c', label: 'Anonymous Panda', myRole: 'User1', status: 'Closed', date: '9 November'}
  ];
  const messages = new Map(rooms.map(room => [room.id, [
    {own: false, text: 'A little break between classes?', time: '14:02'},
    {own: true, text: 'Exactly what I needed. That last lecture was a lot.', time: '14:03'},
    {own: false, text: 'Same here. What helps you switch off?', time: '14:03'},
    {own: true, text: 'A walk, a playlist, and absolutely no slides for a while.', time: '14:04'},
    {own: false, text: 'That sounds like a good plan. I usually sketch something.', time: '14:05'},
    {own: true, text: 'Anything in particular?', time: '14:05'},
    {own: false, text: 'Mostly the small things I notice around campus.', time: '14:06'}
  ].map((message, index) => ({...message, id: `${room.id}-message-${index}`}))]));
  const initialMessages = [...messages].map(([id, list]) => [id, list.map(message => ({...message}))]);
  const revealedRoomIds = new Set();
  let experience = 'matching';
  let step = 0;
  let playing = false;
  let flowTimer;
  let animationTimers = [];
  // Visual fixture only: not a server deadline, reservation or authorization.
  let waitingDeadline = null;
  let waitingExpired = false;
  let waitingTimer;
  const waitingSeconds = () => Math.max(0, Math.ceil((waitingDeadline - performance.now()) / 1000));
  const waitingTime = () => `00:${String(waitingSeconds()).padStart(2, '0')}`;
  function resetWaitingDemo() { waitingDeadline = null; waitingExpired = false; }
  function syncWaitingDemo() {
    clearInterval(waitingTimer);
    if (experience !== 'matching' || step !== 3 || waitingExpired) return;
    if (waitingDeadline === null) waitingDeadline = performance.now() + 30000;
    const tick = () => {
      const time = $('#reservation-time');
      if (time) time.textContent = waitingTime();
      if (waitingSeconds() === 0) { clearInterval(waitingTimer); waitingExpired = true; stop(); render(); }
    };
    waitingTimer = setInterval(tick, 250);
    tick();
  }
  let canceled = false;
  let roomId = 'connection-a';
  let filter = 'All';
  let dialog = null;
  let dialogInvoker = null;
  let attachmentTimer;
  let draft = '';
  let keyboard = false;
  let callKind = 'voice';
  let shareKind = 'image';
  let chatRevealed = false;
  let selectedMessageId = null;
  let editSession = null;
  let editError = false;
  let mutationError = false;
  let messageSequence = 0;
  let longPressTimer;
  let longPressOrigin;
  const reportEvidence = new Map();
  const reduced = $('#reduced');
  reduced.checked = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const back = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14 6-6 6 6 6"/></svg>';
  const mark = '<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M12 25c12-20 24 20 40 0M12 39c12-20 24 20 40 0" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round"/></svg>';
  // Reservation completion assigns User1 Fox / User2 Panda. No random species catalog.
  const animalName = (role, room = currentRoom()) => {
    if (!['you','partner'].includes(role)) throw new RangeError('Unknown animal perspective: ' + role);
    const own = EZoneAnimals.identifierForRole(room.myRole);
    return role === 'you' ? own : EZoneAnimals.identifierForRole(room.myRole === 'User1' ? 'User2' : 'User1');
  };
  function character(role, room = currentRoom()) {
    return EZoneAnimals.render(animalName(role, room));
  }
  const bar = title => `<div class="appbar"><button class="icon-button" data-action="back" aria-label="Go back">${back}</button><span class="brand-small">${title}</span><span class="appbar-end" aria-hidden="true">${mark}</span></div>`;
  const button = (text, action, secondary = false, disabled = false) => `<button type="button" class="phone-button${secondary ? ' secondary' : ''}" data-action="${action}" ${disabled ? 'disabled' : ''}>${text}</button>`;
  const copy = (title, text, extra = '') => `<div class="content-copy"><h2>${title}</h2><p>${text}</p>${extra}</div>`;
  const actions = content => `<div class="actions">${content}</div>`;
  const status = text => `<div class="status-line">${text}</div>`;
  // CSS owns the visual cycle; removing the state DOM also removes its animation.
  // The accessible description stays static while only hidden decorative dots change.
  const animatedEllipsis = (text, description) => `<span class="ellipsis-status"><span class="sr-only">${description}</span><span class="waiting-visual" aria-hidden="true">${text}<span class="waiting-dots"><span>...</span></span></span></span>`;
  const connectionSymbol = () => `<svg class="connection-symbol" viewBox="0 0 64 56" aria-hidden="true">
    <ellipse class="connection-highlight" cx="32" cy="27" rx="30" ry="25"/>
    <g class="connection-bubble bubble-left"><path class="bubble-body" d="M13 7h16q8 0 8 8v6q0 8-8 8h-7l2 7-10-7h-1q-8 0-8-8v-6q0-8 8-8Z"/><path class="bubble-speech" d="M13 18h13"/></g>
    <g class="connection-bubble bubble-right"><path class="bubble-body" d="M35 20h16q8 0 8 8v8q0 8-8 8h-6l-10 6 3-6h-3q-8 0-8-8v-8q0-8 8-8Z"/><path class="bubble-speech" d="M36 32h14"/></g>
  </svg>`;

  function scene(type = '', identities = false) {
    const isReveal = experience === 'reveal';
    // Matching has no partner until a reservation exists. Derive presentation
    // from the state on every render, including Replay, Back and motion changes.
    const hasPartner = isReveal || experience === 'matching' && step >= 1 && step <= 4 && !canceled;
    const mutualConnection = isReveal && step >= 3 || experience === 'matching' && step === 4 && hasPartner;
    const authorizedFixture = isReveal && step >= 3;
    const roleReady = role => !isReveal && (step === 4 || step === 3 && role === 'you');
    const person = (role, name) => `<div class="person-card ${role}${isReveal ? ' identity-card' : ''}${roleReady(role) ? ' is-ready' : ''}">
      ${isReveal ? `${authorizedFixture ? `<div class="identity"><div class="initial-art">${role === 'you' ? 'R' : 'S'}</div><strong>${name}</strong><small>${role === 'you' ? 'You' : 'Your connection'}</small><span class="identity-label">Shared with each other</span></div>` : ''}<div class="cover" aria-hidden="${authorizedFixture}">` : ''}
      <div class="avatar">${character(role)}</div><strong>${role === 'you' ? 'You' : 'Partner'}</strong><small>${animalName(role)}</small>${isReveal ? '</div>' : ''}
      ${roleReady(role) ? `<span class="ready-seal" aria-label="${role === 'you' ? 'You are ready' : 'Partner is ready'}"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5 10 3 3 7-7"/></svg></span>` : ''}</div>`;
    const mood = isReveal ? `reveal-${step}` : ['searching', 'reserved', 'ready', 'waiting', 'matched', 'recovery'][step];
    return `<div class="scene ${isReveal ? 'reveal-scene' : ''} ${type} scene--${mood} ${canceled ? 'is-canceled' : ''} ${identities ? 'revealed' : ''}" aria-label="${hasPartner ? 'Two original anonymous EZone characters, representing You and Partner' : 'Your anonymous animal character'}">
      <div class="waves" aria-hidden="true"><span class="ring"></span><span class="ring"></span><span class="ring"></span></div>
      ${hasPartner ? '<svg class="connection-stroke" viewBox="0 0 180 70" aria-hidden="true"><path d="M0 40c35-65 65 65 100 0s55 0 80-20"/></svg>' : ''}
      ${mutualConnection ? connectionSymbol() : ''}
      ${person('you', identity.you)}${hasPartner ? person('partner', identity.partner) : ''}
      ${type === 'single' && step === 0 && !canceled ? '<span class="search-seed" aria-hidden="true"></span>' : ''}
      ${!isReveal && step === 4 ? '<span class="pair-caption">A hello from both sides.</span>' : ''}
    </div>`;
  }

  function matchingView() {
    if (step === 3 && waitingExpired) {
      return bar('Random Match') + scene('reservation-expired') + copy('A hello for<br>another time.', 'This connection wasn’t confirmed in time. Your other chats stay open.', '<p class="reservation-countdown">Holding this match for <strong>00:00</strong></p>') + actions(button('Find another connection', 'restart'));
    }
    const headings = ['Who’s on your<br>wavelength?', 'A possible hello.', 'Two sides.<br>One hello.', 'You’re ready.<br>Give them a moment.', 'Hello, connection.', 'A little pause.<br>Let’s reconnect.'];
    const descriptions = [
      'Looking for a new conversation. Your other chats stay open.',
      'A potential partner is reserved. You both choose whether to begin.',
      'A chat starts only when you both choose Ready. The reservation window is 30 seconds.',
      'You’re ready. Your partner still needs to confirm. No chat has started yet.',
      'An anonymous chat, without a countdown. Keep talking at your own pace.',
      'The connection was interrupted. The outcome is unknown; retry before starting over.'
    ];
    let extra = '';
    let controls = '';
    if (step === 0) {
      extra = status(canceled ? 'Your search has stopped.' : animatedEllipsis('Looking for someone new', 'Looking for someone new'));
      controls = canceled ? button('Find a new connection', 'restart') : button('Cancel search', 'cancel', true);
    } else if (step === 1) {
      extra = status('You both get to choose.');
      controls = button('Review connection', 'next') + button('Cancel reservation', 'cancel', true);
    } else if (step === 2) {
      extra = '<div class="readiness"><span>You <b>Your choice</b></span><span>Partner <b>Not confirmed</b></span></div>';
      controls = button('I’m ready', 'next') + button('Cancel reservation', 'cancel', true);
    } else if (step === 3) {
      extra = `<div class="readiness"><span>You <b>Ready</b></span><span>Partner <b>${animatedEllipsis('Waiting', 'Waiting for partner confirmation')}</b></span></div>`;
      controls = button('Cancel reservation', 'cancel', true);
    } else if (step === 4) {
      extra = status('Your connection is ready.');
      controls = button('Open chat', 'anonymous-chat') + '<p class="info-line">You can match again and keep this chat.</p>';
    } else {
      extra = '<div class="error-detail">Progress is paused. Your existing rooms are unaffected.</div>';
      controls = button('Check connection', 'recover') + button('Leave search', 'cancel', true);
    }
    const countdown = step === 3 ? `<p class="reservation-countdown" role="timer" aria-live="off" aria-label="Reservation time remaining">Holding this match for <strong id="reservation-time">${waitingTime()}</strong></p>` : '';
    const content = copy(canceled && step === 0 ? 'Take your time.' : headings[step], canceled && step === 0 ? 'Your search has stopped. Your chats remain available.' : descriptions[step], extra);
    return bar('Random Match') + scene(step === 0 || step === 5 ? 'single' : step === 4 ? 'success' : '') + content.replace('</h2>', `</h2>${countdown}`) + actions(controls);
  }

  function icon(name) {
    const paths = {
      menu: '<circle cx="12" cy="5" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="12" cy="19" r="1"/>',
      send: '<path d="m4 11 16-7-5 16-3-6-8-3Zm8 3 8-10"/>',
      call: '<path d="m5 4 4 1 1 5-3 2q2 4 5 5l2-3 5 1 1 4c-1 5-9 1-13-3S0 5 5 4Z"/>',
      video: '<rect x="3" y="6" width="12" height="12" rx="3"/><path d="m15 10 6-3v10l-6-3"/>',
      plus: '<path d="M12 5v14M5 12h14"/>',
      pin: '<path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Z"/><circle cx="12" cy="10" r="2"/>',
      image: '<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8" cy="8" r="1.5"/><path d="m3 17 5-5 4 4 4-6 5 7"/>',
      camera: '<path d="m4 7 4-1 2-3h4l2 3 4 1v13H4Z"/><circle cx="12" cy="13" r="4"/>',
      check: '<path d="m5 12 4 4L19 6"/>',
      close: '<path d="m6 6 12 12M18 6 6 18"/>',
      chevron: '<path d="m9 6 6 6-6 6"/>',
      info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7v1"/>'
    };
    return `<svg viewBox="0 0 24 24" aria-hidden="true">${paths[name] || paths.info}</svg>`;
  }

  const escapeText = value => String(value).replace(/[&<>"']/g, ch => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[ch]));
  const currentRoom = () => rooms.find(room => room.id === roomId);
  const canChangeMessages = () => currentRoom().status === 'Active' && !(experience === 'chat' && [8,9].includes(step));
  const selectedMessage = () => messages.get(roomId).find(message => message.id === selectedMessageId);
  const editableMessage = message => message?.own && !message.unsent && (!message.type || message.type === 'text') && canChangeMessages();
  const actionRow = (label, action, description = '', danger = false) => `<button class="room-action${danger ? ' danger' : ''}" data-action="${action}"><span><strong>${label}</strong>${description ? `<small>${description}</small>` : ''}</span>${icon('chevron')}</button>`;

  function messageContent(message) {
    if (message.unsent) return '<span class="unsent-message">This message was unsent.</span>';
    if (message.type === 'photo') return `<div class="shared-photo">${EZoneSharing.photo(message.photo)}</div>`;
    if (message.type === 'location') return '<div class="shared-location">' + icon('pin') + '<strong>A location shared once.</strong><span>This is a single position, not live tracking.</span></div>';
    if (message.type === 'live-location') {
      const session = EZoneSharing.getSession(message.sharingId);
      const state = session?.status || 'expired';
      const labels = {active:'Live location is being shared.', stopped:'Live location sharing stopped.', expired:'Live location sharing ended.', interrupted:'Live location updates interrupted.'};
      return `<div class="shared-location">${icon('pin')}<strong>${labels[state]}</strong>${state === 'active' ? `<span>${Math.ceil(session.remaining / 60)} minutes remaining</span>` : ''}${['active','interrupted'].includes(state) ? '<button data-action="view-live">View sharing</button>' : ''}</div>`;
    }
    return escapeText(message.text);
  }

  function chatView(isRevealed, mode = '') {
    const closed = mode === 'closed' || currentRoom().status === 'Closed';
    const restricted = mode === 'restricted';
    const list = messages.get(roomId);
    const history = list.map((message, index) => {
      const actionable = !closed && !restricted && editableMessage(message);
      return `<div class="message-group ${message.own ? 'own' : ''}" data-message="${message.id}"><div class="message-content" ${actionable ? `data-own-message="${message.id}"` : ''}><div class="chat-bubble${message.own ? ' own' : ''}${editSession?.id === message.id ? ' is-editing' : ''}">${messageContent(message)}</div>${actionable ? `<button type="button" class="message-actions" data-action="message-actions" data-message-id="${message.id}" aria-label="Actions for your message at ${message.time}" aria-haspopup="dialog">${icon('menu')}</button>` : ''}</div><div class="message-meta">${message.edited && !message.unsent ? '<span>Edited</span>' : ''}${index === list.length - 1 || list[index + 1].own !== message.own || message.unsent ? `<time>${message.time}</time>` : ''}</div></div>`;
    }).join('');
    const profile = isRevealed ? `<span class="chat-initial">S</span>` : character('partner');
    const safety = mode === 'warning' ? `<div class="safety-banner"><strong>Let’s keep this a kind space.</strong><p>A message crossed our community guidelines. Take a moment before sending.</p><button data-action="safety-info">Why am I seeing this?</button><button data-action="dismiss-warning">Got it</button></div>` : restricted ? `<div class="safety-banner"><strong>Sending is temporarily paused.</strong><p>You can still read your chats and ask for a review.</p><button data-action="restriction-info">View restriction details</button></div>` : '';
    const canShowTools = isRevealed && !closed;
    const calls = canShowTools ? `<button type="button" class="icon-button header-call" data-action="voice" aria-label="Voice call">${icon('call')}</button><button type="button" class="icon-button header-call" data-action="video" aria-label="Video call">${icon('video')}</button>` : '';
    const attachments = canShowTools ? `<div class="attachment-menu" id="attachments" role="group" aria-label="Attachments" hidden><button type="button" data-action="media">${icon('image')}<span>Media</span></button><button type="button" data-action="location">${icon('pin')}<span>Location</span></button></div>` : '';
    return `<div class="chat-shell ${keyboard && !closed ? 'keyboard-open' : ''}">
      <header class="conversation-header${canShowTools ? ' has-calls' : ''}"><button class="icon-button" data-action="rooms" aria-label="Back to chats">${back}</button><button class="chat-person" data-action="details"><span class="avatar">${profile}</span><span><strong>${isRevealed ? identity.partner : currentRoom().label}</strong><small>${closed ? 'Closed conversation' : isRevealed ? 'Identities shared' : 'Your identities stay private'}</small></span></button>${calls}<button class="icon-button" data-action="room-menu" aria-label="Room actions" aria-haspopup="dialog">${icon('menu')}</button></header>
      ${safety}
      <div class="chat-body" role="region" aria-label="Conversation history" tabindex="0"><p class="conversation-date">12 November</p><p class="conversation-intro">${isRevealed ? 'You both agreed to reveal your identities. Your earlier conversation stays here.' : 'A little hello can go a long way. Share only what feels comfortable.'}</p>${history}</div>
      ${closed ? '<div class="read-only-notice"><strong>This conversation has ended.</strong><span>Your history is available to read. New messages are turned off.</span></div>' : `<div class="composer-dock${canShowTools ? ' has-attachments' : ''}">${editSession ? `<div class="edit-banner"><strong>Editing your message</strong><button data-action="cancel-edit">Cancel</button>${editError ? '<p role="status">Couldn’t save this change. Your original message is unchanged. Try again.</p>' : ''}</div>` : ''}${attachments}<form class="composer" id="composer">${canShowTools ? `<button type="button" class="attachment-toggle icon-button" data-action="attachments" aria-label="Add an attachment" aria-expanded="false" aria-controls="attachments" ${editSession ? 'disabled' : ''}>${icon('plus')}</button>` : ''}<label class="sr-only" for="message">${editSession ? 'Edit your message' : 'Message'}</label><textarea id="message" rows="1" maxlength="2000" placeholder="${restricted ? 'Sending is paused' : 'Write a message...'}" ${restricted ? 'disabled' : ''}>${escapeText(draft)}</textarea><button class="send-button${editSession ? ' save-edit' : ''}" type="submit" aria-label="${editSession ? 'Save edited message' : 'Send message'}" ${restricted || !draft.trim() ? 'disabled' : ''}>${editSession ? 'Save' : icon('send')}</button></form></div>`}
      ${keyboard && !closed ? '<div class="keyboard-placeholder" aria-hidden="true"><span>Q W E R T Y U I O P</span><span>A S D F G H J K L</span><span>Z X C V B N M</span><div></div></div>' : ''}</div>`;
  }

  function roomListView() {
    const visible = rooms.filter(room => filter === 'All' || room.status === filter);
    return `<div class="room-list-screen"><header class="list-header"><h2>Your chats</h2><p>A few hellos, all in one place.</p></header><div class="room-filters" role="group" aria-label="Filter rooms">${['All', 'Active', 'Closed'].map(value => `<button data-filter="${value}" aria-pressed="${filter === value}">${value}</button>`).join('')}</div><div class="room-rows">${visible.map((room, index) => `<button class="room-row" data-room="${room.id}"><span class="avatar">${revealedRoomIds.has(room.id) ? '<span class="chat-initial">S</span>' : character('partner', room)}</span><span class="room-summary"><strong>${revealedRoomIds.has(room.id) ? identity.partner : room.label}</strong><span>${room.status === 'Closed' ? 'Read-only history' : revealedRoomIds.has(room.id) ? 'Identities shared' : 'Anonymous conversation'}</span><small>Started ${room.date}</small></span>${icon('chevron')}</button>`).join('') || '<p class="empty-rooms">No conversations in this view yet.</p>'}</div><p class="list-footnote">Starting a new connection keeps your other chats open.</p>${actions(button('Find a new connection', 'new-match'))}</div>`;
  }

  function detailView() {
    const closed = currentRoom().status === 'Closed';
    return bar('Room details') + `<div class="room-detail-body"><div class="detail-character">${chatRevealed ? '<span class="initial-art">S</span>' : character('partner')}</div><h2>${chatRevealed ? identity.partner : currentRoom().label}</h2><p>${closed ? 'This conversation is closed.' : 'A conversation at your own pace.'}</p><dl class="room-facts"><dt>Conversation</dt><dd>${closed ? 'Read-only' : 'Open'}</dd><dt>Identity</dt><dd>${chatRevealed ? 'Shared by mutual consent' : 'Anonymous'}</dd><dt>Started</dt><dd>${currentRoom().date}</dd>${chatRevealed ? '<dt>Shared profile</dt><dd>Display name and avatar</dd>' : ''}</dl>${actionRow(closed ? 'Read conversation' : 'Return to chat', 'return-chat')}${!closed && !chatRevealed ? actionRow('Identity reveal', 'reveal-study', 'A choice you both make') : ''}${actionRow('Report user', 'report', 'Tell us about a concern')}${!closed ? actionRow('Unmatch', 'unmatch', 'End this connection only', true) : ''}</div>`;
  }

  function reportView() {
    return bar('Report user') + `<form id="report-form" class="form-screen"><h2>Tell us what happened.</h2><p>Your report is about this conversation. Choose the closest reason and share any helpful context.</p><label for="report-reason">Reason</label><select id="report-reason" required><option value="">Choose a reason</option><option>Harassment or bullying</option><option>Threats or harmful content</option><option>Privacy concern</option><option>Other concern</option></select><label for="report-context">Anything else?</label><textarea id="report-context" rows="4" maxlength="1000" placeholder="Add context if you’d like"></textarea><p class="form-help">Reporting ends this connection. Relevant evidence is preserved for review.</p>${button('Submit report', 'submit-report')}${button('Return to chat', 'return-chat', true)}</form>`;
  }

  function unmatchView() {
    return bar('Unmatch') + `<div class="form-screen"><div class="small-pair">${character('you')}${character('partner')}</div><h2>Ready to leave<br>this connection?</h2><p>Only this conversation will close. Your other chats stay open, and this history remains available to read.</p>${button('Unmatch this connection', 'confirm-unmatch')}${button('Keep chatting', 'return-chat', true)}</div>`;
  }

  function callView() {
    return bar(callKind === 'voice' ? 'Voice call' : 'Video call') + `<div class="call-study"><div class="call-mode" role="group" aria-label="Call type"><button data-call="voice" aria-pressed="${callKind === 'voice'}">Voice</button><button data-call="video" aria-pressed="${callKind === 'video'}">Video</button></div><div class="call-portrait"><span>S</span></div><h2>${identity.partner}</h2><p>Ready for a conversation?</p><p class="call-permission">Calls need mutual identity reveal, call access and your permission.</p><div class="call-preview-actions">${button('Back to conversation', 'return-chat')}</div></div>`;
  }

  function sharingView() {
    return EZoneSharing.render(shareKind, {bar, icon, button, roomId});
  }

  function chatStudyView() {
    if (step === 0) return roomListView();
    if (step === 2) return chatView(false, 'closed');
    if (step === 3) return detailView();
    if (step === 4) return reportView();
    if (step === 5) return unmatchView();
    if (step === 10) return callView();
    if (step === 11) return sharingView();
    return chatView(chatRevealed, step === 7 ? 'warning' : step === 8 || step === 9 ? 'restricted' : '');
  }

  function revealView() {
    if (step === 5) return chatView(true);
    const titles = ['A little more than<br>a nickname.', 'Your choice.<br>Your connection.', 'You agreed.<br>They choose next.', 'Unfold the<br>connection.', 'Same connection.<br>A new chapter.'];
    const descriptions = [
      'You can choose to share a little more. Staying anonymous is always a choice before you agree.',
      'Review exactly what this room would share. Nothing changes until you both agree.',
      'Your partner stays anonymous until mutual consent and identity access are confirmed.',
      'You both agreed to reveal your identities.',
      'Your display names and avatars are now shared in this conversation. Your other chats stay as they are.'
    ];
    let controls = '';
    if (step === 0) controls = button('Review what you’ll share', 'next') + button('Keep chatting anonymously', 'anonymous-chat', true);
    if (step === 1) controls = button('Review consent sheet', 'sheet');
    if (step === 2) controls = button('Back to chat', 'anonymous-chat', true);
    if (step === 3) controls = button('Skip animation', 'next', true);
    if (step === 4) controls = button('Continue chatting', 'next');
    return bar('Identity reveal') + scene(step === 3 ? 'reveal-play' : '', step === 4) + copy(titles[step], descriptions[step], status(step === 0 ? 'Both people need to agree.' : step === 3 ? '<span id="reveal-phase">A little closer...</span>' : step === 4 ? 'You chose this together.' : 'Your partner stays anonymous for now.')) + actions(controls) + (step === 1 ? consentSheet() : '');
  }

  function consentSheet() {
    return `<div class="sheet-backdrop"><section class="consent-sheet" role="dialog" aria-labelledby="consent-title" aria-describedby="consent-description"><div class="sheet-handle" aria-hidden="true"></div><div class="consent-art" aria-hidden="true">${character('you')}${character('partner')}</div><h3 id="consent-title">Unfold, together.</h3><p id="consent-description">Both choose. This room only. Once you both agree, the reveal is permanent; your other rooms stay anonymous.</p><div class="disclosure"><span>Display name</span><span>Avatar</span></div><p>Your email and private account details stay private.</p>${button('Agree to reveal', 'next')}${button('Keep anonymous', 'keep-anonymous', true)}</section></div>`;
  }

  function dialogMarkup() {
    let title = '';
    let content = '';
    if (dialog === 'message-actions') {
      title = 'Your message';
      content = editableMessage(selectedMessage()) ? actionRow('Edit message', 'edit-message') + actionRow('Unsend message', 'unsend-message', '', true) : '<p>This message can’t be changed here.</p>';
    } else if (dialog === 'unsend-confirm') {
      title = 'Unsend this message?';
      content = '<p>The message will be replaced in the visible conversation. This does not erase what someone already saw or remove report and moderation records.</p>' + (mutationError ? '<p class="mutation-error" role="status">Couldn’t unsend this message. It is unchanged. Try again.</p>' : '') + button(mutationError ? 'Try again' : 'Unsend', 'confirm-unsend') + button('Cancel', 'close-dialog', true);
    } else if (dialog === 'room-menu') {
      title = 'This connection';
      content = actionRow('Room details', 'details') + actionRow('Report user', 'report') + (currentRoom().status === 'Active' ? actionRow('Unmatch', 'unmatch', '', true) : '');
    } else if (dialog === 'safety-info') {
      title = 'A moment to reset';
      content = '<p>This is a warning about a confirmed community-guidelines violation. Keep your next messages respectful. Repeated confirmed violations may lead to a temporary pause on sending.</p>' + button('Back to conversation', 'close-dialog');
    } else if (dialog === 'restriction-info') {
      title = 'About this restriction';
      content = '<p>Sending messages is temporarily paused. You can still read your conversations and appeal the decision. This is a chat restriction, not an account ban.</p><p>Check this information for updates about your access.</p>' + button('Ask for a review', 'appeal');
    } else if (dialog === 'appeal') {
      title = 'Ask for a review';
      content = '<p>Tell us why you think this restriction should be reviewed. Asking for a review does not automatically restore sending.</p><form id="appeal-form"><label for="appeal-note">Your explanation</label><textarea id="appeal-note" rows="4" maxlength="1000" required></textarea>' + button('Send appeal', 'submit-appeal') + '</form>';
    } else if (dialog === 'appeal-sent') {
      title = 'Your appeal is awaiting review.';
      content = '<p>You can continue reading your conversations. Sending remains paused while the decision is reviewed.</p>' + button('Back to conversation', 'close-dialog');
    } else if (dialog === 'report-sent') {
      title = 'Thank you for speaking up.';
      content = '<p>This connection is closed. Relevant report evidence is preserved. Your other conversations stay open.</p>' + button('Read this conversation', 'return-chat');
    }
    return `<div class="sheet-backdrop action-backdrop"><section class="consent-sheet action-sheet" role="dialog" aria-labelledby="sheet-title"><button class="sheet-close icon-button" data-action="close-dialog" aria-label="Close dialog">${icon('close')}</button><h3 id="sheet-title">${title}</h3>${content}</section></div>`;
  }

  function openDialog(name, invoker = document.activeElement) {
    stop();
    if (!dialog) dialogInvoker = invoker;
    dialog = name;
    $('#phone-content .action-backdrop')?.remove();
    $('#phone-content').insertAdjacentHTML('beforeend', dialogMarkup());
    [...$('#phone-content').children].forEach(child => { child.inert = !child.classList.contains('action-backdrop'); });
    $('.action-sheet textarea, .action-sheet button')?.focus({preventScroll: true});
  }

  function closeDialog() {
    dialog = null;
    $('.action-backdrop')?.remove();
    [...$('#phone-content').children].forEach(child => { child.inert = false; });
    if (dialogInvoker?.isConnected) dialogInvoker.focus({preventScroll: true});
    else $('#phone-content button')?.focus({preventScroll: true});
  }

  function stop() {
    playing = false;
    clearTimeout(flowTimer);
    $('#play').textContent = 'Play flow';
  }

  function render() {
    clearInterval(waitingTimer);
    if (experience === 'matching' && step === 3 && waitingDeadline === null && !waitingExpired) waitingDeadline = performance.now() + 30000;
    if (experience !== 'matching' || step !== 3) resetWaitingDemo();
    clearTimeout(attachmentTimer);
    clearTimeout(longPressTimer);
    dialog = null;
    animationTimers.forEach(clearTimeout);
    animationTimers = [];
    document.body.classList.toggle('reduced', reduced.checked);
    document.body.classList.toggle('motion-override', !reduced.checked);
    const labels = experience === 'matching' ? matching : experience === 'reveal' ? reveal : chat;
    $('#state-list').innerHTML = labels.map((label, index) => `<button data-step="${index}" ${index === step ? 'aria-current="step"' : ''}>${label}</button>`).join('');
    document.querySelectorAll('[data-experience]').forEach(el => el.setAttribute('aria-pressed', el.dataset.experience === experience));
    $('#experience-title').textContent = experience === 'matching' ? 'Connecting Waves' : experience === 'reveal' ? 'Unfold the Connection' : 'Conversations that stay with you';
    $('#phone-content').classList.toggle('is-chat', experience === 'chat');
    // Selecting an authorized future storyboard supplies a fictional authorization context.
    // This is never an application authorization check or a server permission grant.
    if (experience === 'reveal' && step >= 3 || experience === 'chat' && [6,10,11].includes(step)) revealedRoomIds.add(roomId);
    chatRevealed = revealedRoomIds.has(roomId);
    $('#phone-content').innerHTML = experience === 'matching' ? matchingView() : experience === 'reveal' ? revealView() : chatStudyView();
    $('#phone-content').classList.toggle('is-chat', !!$('.chat-shell'));
    const nestedSheet = $('#phone-content .sheet-backdrop');
    if (nestedSheet && nestedSheet.parentElement !== $('#phone-content')) $('#phone-content').append(nestedSheet);
    if ($('.sheet-backdrop')) {
      [...$('#phone-content').children].forEach(child => { if (!child.classList.contains('sheet-backdrop')) child.inert = true; });
    }
    $('#phone-content').scrollTop = 0;
    if ($('.chat-body')) $('.chat-body').scrollTop = $('.chat-body').scrollHeight;
    sizeMessageInput();
    $('#partner-event').hidden = !(experience === 'matching' && step === 3 && !waitingExpired || experience === 'reveal' && step === 2);
    $('#partner-event').textContent = experience === 'matching' ? 'Demo: partner confirms Ready' : 'Demo: partner agrees to reveal';
    $('#keyboard').hidden = !$('#composer') || !!$('#message:disabled');
    $('#keyboard').setAttribute('aria-pressed', String(keyboard));
    $('#keyboard').textContent = keyboard ? 'Hide keyboard layout' : 'Show keyboard layout';
    $('#play').disabled = experience === 'chat';
    $('#play').title = experience === 'chat' ? 'Use the chat state controls and room actions to explore.' : 'Play the selected storyboard';
    const sharing = experience === 'chat' && step === 11;
    $('#sharing-state-wrap').hidden = !sharing;
    if (sharing) {
      $('#sharing-state').innerHTML = EZoneSharing.scenarios(shareKind).map(([value, label]) => `<option value="${value}">${label}</option>`).join('');
      $('#sharing-state').value = EZoneSharing.scenario(shareKind);
    }
    $('#advance-time').hidden = !(sharing && shareKind === 'location' && EZoneSharing.active());
    $('#mutation-wrap').hidden = !$('.chat-shell') || !canChangeMessages();
    $('#note-title').textContent = labels[step];
    $('#note-body').textContent = experience === 'matching' ? 'An outward-reaching gesture settles into a shared connection. The action area stays calm while the illustration moves.' : 'The same two cards carry the story from anonymity to a deliberately authorized disclosure.';
    $('#note-intent').textContent = step === 5 && experience === 'matching' ? 'The animal settles and the connection breaks. Recovery never claims a new match.' : 'Selected Lavender direction: original Fox/Panda artwork follows backend role labels. Two interlocking chat bubbles express a mutual connection.';
    $('#note-interaction').textContent = experience === 'matching' ? 'Ready is explicit. Reserved is not matched. Recovery preserves an uncertain outcome.' : 'Consent is explicit and room-specific. The animation follows simulated mutual authorization.';
    $('#note-boundary').textContent = experience === 'matching' ? '30-second reservation; persistent rooms; no five-minute chat or continuation decision.' : 'Reveal, eligibility and permissions are future backend work. No affinity score or private identity is invented.';
    if (experience === 'chat') {
      const screen = [11,12,14,13,16,15,18,12,12,12,19,20][step];
      $('#note-body').textContent = `Screen ${screen} in the approved 26-screen scope. Sheets and safety examples remain states within existing screens.`;
      $('#note-interaction').textContent = 'Room actions affect the selected local fixture only. Nothing is sent, persisted or uploaded. Messages stay in memory until reload.';
      $('#note-boundary').textContent = 'Reveal, media, location, Edit/Unsend and contextual AI safety are future UI studies. The map position and vector thumbnails are synthetic. Live durations are proposals; real authorization, expiration and stopping must be enforced by the backend.';
    }
    $('#announcement').textContent = `Simulated ${labels[step]} state`;
    if (experience === 'matching' && step === 3 && waitingExpired) $('#announcement').textContent = 'Simulated reservation expired';
    history.replaceState(null, '', `#${experience}/${step + 1}`);
    if (experience === 'reveal' && step === 3) {
      if (reduced.checked) {
        $('.reveal-scene').classList.add('revealed');
        $('#reveal-phase').textContent = 'You chose this together.';
      } else {
        animationTimers.push(setTimeout(() => { $('#reveal-phase').textContent = 'Opening up, together...'; }, 450));
        animationTimers.push(setTimeout(() => { $('#reveal-phase').textContent = 'A name to go with your connection.'; }, 1050));
        animationTimers.push(setTimeout(() => { $('#reveal-phase').textContent = 'You chose this together.'; }, 1700));
      }
    }
    if (experience === 'chat' && step === 9) openDialog('appeal');
    syncWaitingDemo();
  }

  function select(index) {
    const fromPhone = $('#phone-content').contains(document.activeElement);
    const fromStates = $('#state-list').contains(document.activeElement);
    cancelEdit(); stop(); resetWaitingDemo(); step = index; canceled = false; render();
    if (fromPhone) ($('.consent-sheet button') || $('#phone-content .actions button') || $('#phone-content button'))?.focus({preventScroll: true});
    else if (fromStates) $(`[data-step="${step}"]`)?.focus({preventScroll: true});
  }
  function goChat(index) { experience = 'chat'; select(index); }
  function returnToChat() { goChat(currentRoom().status === 'Closed' ? 2 : revealedRoomIds.has(roomId) ? 6 : 1); }
  function resetFixtures() {
    stop(); revealedRoomIds.clear();
    rooms.forEach((room, index) => { room.status = index === 2 ? 'Closed' : 'Active'; });
    initialMessages.forEach(([id, list]) => messages.set(id, list.map(message => ({...message}))));
    EZoneSharing.reset(); reportEvidence.clear(); editSession = null; editError = false; mutationError = false; selectedMessageId = null;
    $('#mutation-outcome').value = 'success';
    roomId = 'connection-a'; draft = ''; filter = 'All'; keyboard = false; step = 0; shareKind = 'image'; callKind = 'voice';
    render();
  }

  function appendLocalMessage(message) {
    messages.get(roomId).push({own: true, time: '14:07', id: `local-message-${++messageSequence}`, ...message});
  }
  function redrawSharing() {
    render();
    ($('#phone-content [role="dialog"] button') || $('.picker-screen button'))?.focus({preventScroll:true});
  }
  const sharingActions = () => ({redraw:redrawSharing, send:appendLocalMessage, returnChat:() => { returnToChat(); $('#message')?.focus({preventScroll:true}); }});

  function cancelEdit() {
    if (editSession?.roomId === roomId) draft = editSession.savedDraft;
    editSession = null; editError = false;
  }

  function consumeFailure(kind) {
    if ($('#mutation-outcome').value !== `${kind}-error`) return false;
    $('#mutation-outcome').value = 'success'; return true;
  }

  function beginEdit() {
    const message = selectedMessage();
    if (!editableMessage(message)) return;
    cancelEdit();
    editSession = {id: message.id, roomId, savedDraft: draft};
    draft = message.text; render(); $('#message').focus({preventScroll: true});
  }

  function saveEdit() {
    const message = messages.get(roomId).find(item => item.id === editSession?.id);
    if (!editSession || editSession.roomId !== roomId || !editableMessage(message) || !draft.trim()) return;
    if (consumeFailure('edit')) { editError = true; render(); $('#message').focus({preventScroll: true}); return; }
    const nextText = draft.trim();
    const savedDraft = editSession.savedDraft;
    editSession = null; editError = false;
    message.revisions = [...(message.revisions || []), message.text];
    message.text = nextText; message.edited = true;
    draft = savedDraft; render(); $('#message').focus({preventScroll: true});
  }

  function openMessageActions(id, invoker) {
    selectedMessageId = id; mutationError = false;
    if (editableMessage(selectedMessage())) openDialog('message-actions', invoker);
  }

  function sizeMessageInput() {
    const input = $('#message');
    if (!input) return;
    const transcript = $('.chat-body');
    const atBottom = transcript && transcript.scrollHeight - transcript.scrollTop - transcript.clientHeight < 24;
    input.style.height = 'auto';
    const style = getComputedStyle(input);
    const border = parseFloat(style.borderTopWidth) + parseFloat(style.borderBottomWidth);
    input.style.height = `${Math.min(input.scrollHeight + border, 112)}px`;
    if (atBottom) transcript.scrollTop = transcript.scrollHeight;
  }

  function setAttachments(open, restoreFocus = false) {
    const menu = $('#attachments');
    const toggle = $('.attachment-toggle');
    if (!menu || !toggle) return;
    const transcript = $('.chat-body');
    const atBottom = transcript && transcript.scrollHeight - transcript.scrollTop - transcript.clientHeight < 24;
    const hideMenu = () => {
      menu.hidden = true;
      if (atBottom) transcript.scrollTop = transcript.scrollHeight;
    };
    clearTimeout(attachmentTimer);
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Close attachments' : 'Add an attachment');
    menu.classList.toggle('is-closing', !open);
    menu.inert = !open;
    if (open) {
      menu.hidden = false;
      if (atBottom) transcript.scrollTop = transcript.scrollHeight;
      menu.querySelector('button').focus({preventScroll: true});
    } else {
      if (reduced.checked) hideMenu();
      else attachmentTimer = setTimeout(hideMenu, 120);
      if (restoreFocus) toggle.focus({preventScroll: true});
    }
  }

  document.addEventListener('pointerdown', event => {
    if ($('.attachment-toggle[aria-expanded="true"]') && !event.target.closest('.attachment-menu, .attachment-toggle')) setAttachments(false);
    const owned = event.target.closest('[data-own-message]');
    if (owned && !event.target.closest('button') && (event.button === 0 || event.pointerType === 'touch')) {
      longPressOrigin = {x:event.clientX, y:event.clientY};
      clearTimeout(longPressTimer);
      longPressTimer = setTimeout(() => openMessageActions(owned.dataset.ownMessage, owned.querySelector('.message-actions')), 500);
    }
  });
  ['pointerup','pointercancel','scroll'].forEach(type => document.addEventListener(type, () => clearTimeout(longPressTimer), true));
  document.addEventListener('pointermove', event => { if (longPressOrigin && Math.hypot(event.clientX-longPressOrigin.x, event.clientY-longPressOrigin.y)>8) clearTimeout(longPressTimer); });
  document.addEventListener('contextmenu', event => { const owned = event.target.closest('[data-own-message]'); if (owned) { event.preventDefault(); clearTimeout(longPressTimer); openMessageActions(owned.dataset.ownMessage, owned.querySelector('.message-actions')); } });
  document.addEventListener('focusin', event => {
    if ($('.attachment-toggle[aria-expanded="true"]') && !event.target.closest('.attachment-menu, .attachment-toggle')) setAttachments(false);
  });
  document.addEventListener('click', event => {
    const target = event.target.closest('button');
    if (!target) return;
    if (target.dataset.experience) {
      if (target.dataset.experience !== 'chat' && currentRoom().status === 'Closed') roomId = rooms.find(room => room.status === 'Active')?.id || rooms[0].id;
      experience = target.dataset.experience; select(0);
    } else if (target.dataset.step !== undefined) {
      const index = Number(target.dataset.step);
      if (experience === 'chat') {
        if (index === 2) roomId = rooms.find(room => room.status === 'Closed').id;
        else if (index === 1) roomId = rooms.find(room => room.status === 'Active' && !revealedRoomIds.has(room.id))?.id || rooms[0].id;
        else if (index > 0 && currentRoom().status === 'Closed') roomId = rooms.find(room => room.status === 'Active')?.id || rooms[0].id;
      }
      select(index);
    } else if (target.dataset.filter) {
      filter = target.dataset.filter; render(); $(`[data-filter="${filter}"]`)?.focus({preventScroll: true});
    } else if (target.dataset.room) {
      roomId = target.dataset.room; draft = ''; returnToChat();
    } else if (target.dataset.call) {
      callKind = target.dataset.call; render();
    } else if (target.dataset.share) {
      shareKind = target.dataset.share; render();
    } else if (target.dataset.photo !== undefined && experience === 'chat' && step === 11 && chatRevealed) {
      EZoneSharing.selectPhoto(Number(target.dataset.photo)); render(); $(`[data-photo="${target.dataset.photo}"]`)?.focus({preventScroll:true});
    } else if (target.dataset.duration !== undefined && experience === 'chat' && step === 11 && chatRevealed) {
      EZoneSharing.selectDuration(Number(target.dataset.duration)); render(); $(`[data-duration="${target.dataset.duration}"]`)?.focus({preventScroll:true});
    } else if (target.dataset.action) {
      const action = target.dataset.action;
      if (experience === 'chat' && step === 11 && chatRevealed && currentRoom().status === 'Active' && EZoneSharing.action(action, sharingActions())) return;
      if (action === 'next') select(Math.min(step + 1, 5));
      if (action === 'back') {
        if (experience === 'chat') { if ([3,4,5,10,11].includes(step)) returnToChat(); else goChat(0); }
        else select(Math.max(step - 1, 0));
      }
      if (action === 'cancel') {
        stop(); experience = 'matching'; step = 0; canceled = true; render();
        $('#phone-content .actions button')?.focus({preventScroll: true});
      }
      if (action === 'restart' || action === 'recover') select(0);
      if (action === 'keep-anonymous') select(0);
      if (action === 'anonymous-chat') {
        returnToChat();
      }
      if (action === 'reveal-study') { experience = 'reveal'; select(0); }
      if (action === 'sheet') render();
      if (action === 'rooms') goChat(0);
      if (action === 'message-actions') openMessageActions(target.dataset.messageId, target);
      if (action === 'edit-message') beginEdit();
      if (action === 'cancel-edit') { cancelEdit(); render(); $('#message')?.focus({preventScroll: true}); }
      if (action === 'unsend-message' && editableMessage(selectedMessage())) openDialog('unsend-confirm');
      if (action === 'confirm-unsend' && editableMessage(selectedMessage())) {
        if (consumeFailure('unsend')) { mutationError = true; openDialog('unsend-confirm'); }
        else {
          const message = selectedMessage();
          if (editSession?.id === message.id) cancelEdit();
          message.unsent = true; mutationError = false; render();
          const placeholder = $(`[data-message="${message.id}"] .chat-bubble`);
          placeholder.tabIndex = -1; placeholder.focus({preventScroll:true});
        }
      }
      if (action === 'view-live' && chatRevealed && currentRoom().status === 'Active') { shareKind = 'location'; goChat(11); }
      if (action === 'attachments') setAttachments(target.getAttribute('aria-expanded') !== 'true', true);
      if (action === 'details') goChat(3);
      if (action === 'report') goChat(4);
      if (action === 'unmatch') goChat(5);
      if (action === 'return-chat') returnToChat();
      if (action === 'new-match') { experience = 'matching'; select(0); }
      if (action === 'room-menu' || action === 'safety-info' || action === 'restriction-info') openDialog(action, target);
      if (action === 'close-dialog') closeDialog();
      if (action === 'appeal') openDialog('appeal');
      if (action === 'submit-appeal') $('#appeal-form').requestSubmit();
      if (action === 'submit-report') $('#report-form').requestSubmit();
      if (action === 'dismiss-warning') returnToChat();
      if (action === 'confirm-unmatch') { currentRoom().status = 'Closed'; draft = ''; returnToChat(); }
      if (['voice','video','media','location'].includes(action) && chatRevealed && currentRoom().status === 'Active') {
        if (action === 'voice' || action === 'video') { callKind = action; goChat(10); }
        else { shareKind = action === 'media' ? 'image' : 'location'; goChat(11); }
      }
    }
  });
  document.addEventListener('input', event => {
    if (event.target.id === 'message') {
      draft = event.target.value;
      sizeMessageInput();
      $('.send-button').disabled = !draft.trim();
    }
  });
  document.addEventListener('submit', event => {
    event.preventDefault();
    if (event.target.id === 'composer') {
      if (editSession) { saveEdit(); return; }
      if (!draft.trim() || currentRoom().status !== 'Active' || experience === 'chat' && [8,9].includes(step)) return;
      appendLocalMessage({text: draft.trim()});
      draft = ''; render(); $('#message')?.focus({preventScroll: true});
    } else if (event.target.id === 'report-form') {
      reportEvidence.set(roomId, messages.get(roomId).map(message => ({...message, revisions: [...(message.revisions || [])]})));
      currentRoom().status = 'Closed'; draft = ''; goChat(2); openDialog('report-sent');
    } else if (event.target.id === 'appeal-form') openDialog('appeal-sent');
  });
  $('#partner-event').addEventListener('click', () => {
    if (experience === 'matching' && (step !== 3 || waitingExpired || waitingSeconds() === 0)) return;
    select(step + 1);
  });
  $('#keyboard').addEventListener('click', () => { keyboard = !keyboard; render(); });
  $('#reset-data').addEventListener('click', resetFixtures);
  $('#sharing-state').addEventListener('change', event => { EZoneSharing.setScenario(shareKind, event.target.value); render(); });
  $('#advance-time').addEventListener('click', () => { EZoneSharing.advance(); render(); });
  $('#replay').addEventListener('click', () => { stop(); resetWaitingDemo(); render(); });
  $('#play').addEventListener('click', () => {
    if (playing) { stop(); return; }
    playing = true; step = 0; canceled = false; $('#play').textContent = 'Pause flow'; render();
    const advance = () => {
      if (!playing) return;
      if (step >= (experience === 'chat' ? chat.length - 1 : 5)) { stop(); return; }
      step += 1; render();
      if (experience === 'matching' && step === 3) { stop(); return; }
      flowTimer = setTimeout(advance, 2800);
    };
    flowTimer = setTimeout(advance, 2800);
  });
  reduced.addEventListener('change', render);
  $('#width').addEventListener('change', event => { $('#device').style.width = `${event.target.value}px`; });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      if ($('.attachment-toggle[aria-expanded="true"]')) setAttachments(false, true);
      else if (dialog) closeDialog();
      else if (experience === 'chat' && step === 11 && EZoneSharing.scenario(shareKind) === 'confirm') EZoneSharing.action('live-duration', sharingActions());
      else if (experience === 'reveal' && step === 1) select(0);
    }
  });
  const route = location.hash.match(/^#(matching|reveal|chat)\/(\d{1,2})$/);
  if (route && Number(route[2]) >= 1 && Number(route[2]) <= (route[1] === 'chat' ? chat.length : 6)) {
    experience = route[1]; step = Number(route[2]) - 1;
    if (experience === 'chat' && step === 2) roomId = 'connection-c';
  }
  render();
})();


