/* Standalone, in-memory Screen 20 storyboards. No device or network APIs. */
window.EZoneSharing = (() => {
  'use strict';
  let media = 'ask';
  let location = 'ask';
  let selectedPhoto = null;
  let cameraAccess = 'ask';
  let duration = 15;
  let sequence = 0;
  let context;
  const sessions = new Map();
  const currentSession = new Map();
  const locationViews = new Map();
  const durations = [[15, '15 minutes'], [60, '1 hour'], [480, '8 hours']];
  const photoNames = ['A plant by the window', 'Coffee and a notebook', 'A quiet hillside', 'Books on a shelf', 'An afternoon skyline', 'A little flower'];
  const mediaStates = [['ask','Photo access not requested'], ['granted','Photo picker available'], ['limited','Selected-photo access'], ['denied','Photo access denied'], ['settings','Photo recovery guidance'], ['camera-ask','Camera access not requested'], ['camera','Camera access granted'], ['camera-denied','Camera access denied'], ['camera-settings','Camera recovery guidance']];
  const locationStates = [['ask','Location not requested'], ['granted','Location available'], ['denied','Location denied'], ['unavailable','Location unavailable'], ['settings','Location recovery guidance'], ['duration','Choose live duration'], ['confirm','Confirm live sharing'], ['active','Live sharing active'], ['stopped','Live sharing stopped'], ['expired','Live sharing expired'], ['interrupted','Live sharing interrupted']];

  function photo(index) {
    const scenes = [
      '<path fill="#e6eee7" d="M0 0h120v120H0z"/><path fill="#fffaf1" d="M15 0h65v80H15z"/><path stroke="#c9d9ce" stroke-width="4" d="M47 0v80M15 40h65"/><path fill="#ae8068" d="m37 78 6 34h33l7-34Z"/><path stroke="#37665f" stroke-width="4" d="M60 83V40"/><path fill="#648776" d="M60 62C29 62 35 34 60 49c20-30 42-10 0 22Z"/>',
      '<path fill="#e8d8c3" d="M0 0h120v120H0z"/><path fill="#fffaf0" d="m12 35 65-8 8 77-65 8Z"/><path stroke="#b7b0c9" stroke-width="2" d="m25 55 42-5m-40 18 42-5m-40 18 42-5"/><circle fill="#9274f4" cx="86" cy="35" r="23"/><circle fill="#f8f4ed" cx="86" cy="35" r="17"/><circle fill="#78533e" cx="86" cy="35" r="12"/>',
      '<path fill="#e8e5f3" d="M0 0h120v120H0z"/><circle fill="#e5c884" cx="88" cy="27" r="13"/><path fill="#93b1a0" d="M0 85 38 40l45 43 37-20v57H0Z"/><path fill="#37665f" d="m0 110 64-45 56 45v10H0Z"/>',
      '<path fill="#f1e8da" d="M0 0h120v120H0z"/><path fill="#b9a5d9" d="M12 28h20v61H12z"/><path fill="#648776" d="M35 40h19v49H35z"/><path fill="#cc947d" d="m64 31 17-6 21 57-17 6Z"/><path fill="#917b67" d="M0 89h120v10H0z"/><path stroke="#fffaf0" stroke-width="3" d="M18 42h8m15 12h7m20-9 8-3"/>',
      '<path fill="#e6dff4" d="M0 0h120v120H0z"/><circle fill="#f7e2ac" cx="84" cy="33" r="15"/><path fill="#8a809f" d="M0 70h25V47h28v45h16V63h31v18h20v39H0Z"/><path fill="#55466d" d="M0 98h39V79h23v24h25V88h33v32H0Z"/>',
      '<path fill="#e6eee7" d="M0 0h120v120H0z"/><path stroke="#37665f" stroke-width="4" d="M60 110V50"/><path fill="#648776" d="M59 96C20 95 29 65 58 87c24-30 42-8 1 14Z"/><g fill="#b9a5d9"><ellipse cx="60" cy="35" rx="12" ry="20"/><ellipse cx="60" cy="35" rx="12" ry="20" transform="rotate(60 60 50)"/><ellipse cx="60" cy="35" rx="12" ry="20" transform="rotate(120 60 50)"/><ellipse cx="60" cy="35" rx="12" ry="20" transform="rotate(180 60 50)"/><ellipse cx="60" cy="35" rx="12" ry="20" transform="rotate(240 60 50)"/><ellipse cx="60" cy="35" rx="12" ry="20" transform="rotate(300 60 50)"/></g><circle fill="#e4c47d" cx="60" cy="50" r="13"/>'
    ];
    return `<svg class="photo-art" viewBox="0 0 120 120" role="img" aria-label="${photoNames[index % 6]}">${scenes[index % 6]}</svg>`;
  }

  function map() {
    return '<figure class="location-map"><svg viewBox="0 0 340 210" role="img" aria-label="Fictional map with a simulated current-location pin"><path fill="#f2eef8" d="M0 0h340v210H0z"/><path fill="#dbe9df" d="M12 15h85v58H12zM222 124h104v69H222zM120 154h55v43h-55z"/><path fill="none" stroke="#c9e2df" stroke-width="24" d="M-20 160C80 80 190 230 360 60"/><g fill="none" stroke="#fff" stroke-width="12"><path d="M45-10 92 220M205-10l-38 230M-10 78l360-27M-5 150l340 9"/></g><path d="M184 87c0 18-20 35-20 35s-20-17-20-35a20 20 0 0 1 40 0Z" fill="#6546c4"/><circle fill="white" cx="164" cy="87" r="7"/></svg><figcaption>This position is shared only when you choose.</figcaption></figure>';
  }

  function permission(title, text, primary, action, secondary = '') {
    return `<div class="permission-view">${context.icon('info')}<h2>${title}</h2><p>${text}</p>${context.button(primary, action)}${secondary}</div>`;
  }

  function renderMedia() {
    const {bar, icon, button} = context;
    let content;
    if (media === 'ask') content = permission('Choose a moment.', 'Choose the photos you want to share. On supported Android versions, the photo picker lets you do this without full library access.', 'Choose photos', 'photos-open');
    else if (media === 'denied') content = permission('Photo access is off.', 'Try the photo picker again. If access is blocked, check the photo permissions for EZone on your phone.', 'Try photo picker', 'photos-open', button('Open Settings', 'photos-settings', true));
    else if (media === 'settings') content = permission('Review photo access.', 'On your phone, open Settings, then Apps, EZone and Permissions. Options vary by Android version. You can also use the system photo picker where available.', 'Return to photos', 'photos-denied');
    else if (media === 'camera-ask') content = permission('Use the camera?', 'Camera access is needed only when you choose to take a photo. Choosing an existing photo does not need it.', 'Continue to camera', 'camera-allow', button('Not now', 'photos-open', true));
    else if (media === 'camera-denied') content = permission('Camera access is off.', 'You can still choose a photo. To use the camera later, review EZone’s camera permission in your phone settings.', 'Choose a photo instead', 'photos-open', button('Open Settings', 'camera-settings', true));
    else if (media === 'camera-settings') content = permission('Review camera access.', 'Open your phone’s Settings, then Apps, EZone and Permissions to review Camera access.', 'Return', 'camera-denied');
    else if (media === 'camera') content = `<div class="camera-study"><div class="camera-frame">${photo(0)}</div><p>Frame your moment.</p>${button('Take photo', 'camera-capture')}${button('Choose a photo instead', 'photos-open', true)}</div>`;
    else {
      const items = media === 'limited' ? [0, 2] : [0, 1, 2, 3, 4, 5];
      content = `<div class="gallery-intro"><p>${media === 'limited' ? 'Only the photos you selected are available.' : 'Choose one photo to share.'}</p>${media === 'limited' ? '<button data-action="photos-open" class="inline-action">Choose more photos</button>' : ''}</div><div class="photo-grid"><button class="camera-tile" data-action="camera-request">${icon('camera')}<span>Camera</span></button>${items.map(index => `<button class="photo-tile" data-photo="${index}" aria-label="Select ${photoNames[index].toLowerCase()}" aria-pressed="${selectedPhoto === index}">${photo(index)}${selectedPhoto === index ? '<span class="photo-selected" aria-hidden="true">' + icon('check') + '</span>' : ''}</button>`).join('')}</div><div class="picker-footer"><p>${selectedPhoto === null ? 'Your choice stays private until you send.' : 'One photo selected.'}</p>${button('Send Photo', 'photo-send', false, selectedPhoto === null)}</div>`;
    }
    return bar(media.startsWith('camera') ? 'Camera' : 'Choose a photo') + `<section class="picker-screen media-picker">${content}<button class="picker-back" data-action="return-chat">Back to conversation</button></section>`;
  }

  function live() { return sessions.get(currentSession.get(context.roomId)); }
  const durationText = value => durations.find(([minutes]) => minutes === value)?.[1] || '15 minutes';
  function remainingText(session) { return session.remaining >= 60 ? `${Math.ceil(session.remaining / 60)} minutes remaining` : 'Less than a minute remaining'; }

  function renderLocation() {
    const {bar, button} = context;
    if (['active','stopped','expired','interrupted'].includes(location) && !live()) location = 'granted';
    let content;
    if (location === 'ask') content = permission('Share on your terms.', 'Location access is needed to choose a position. Nothing is obtained or shared before you choose to continue.', 'Continue', 'location-allow');
    else if (location === 'denied') content = permission('Location access is off.', 'Allow location access when you’re ready, or continue without sharing. You can review access in your phone settings.', 'Try again', 'location-allow', button('Open Settings', 'location-settings', true));
    else if (location === 'settings') content = permission('Review location access.', 'Open Settings, then Apps, EZone and Permissions. Choose the minimum location access needed for the feature. Background access needs a separate explanation.', 'Return', 'location-denied');
    else if (location === 'unavailable') content = permission('We couldn’t find a position.', 'Your location is unavailable. Nothing new has been shared. Try again when location is available.', 'Try again', 'location-allow');
    else if (location === 'duration' || location === 'confirm') {
      content = map() + `<div class="location-copy"><h2>Share for a little while.</h2><p>Live location updates are temporary. You can stop early.</p><div class="duration-options" role="group" aria-label="Live sharing duration">${durations.map(([value, label]) => `<button data-duration="${value}" aria-pressed="${duration === value}">${label}</button>`).join('')}</div><p class="chosen-duration">Sharing duration: ${durationText(duration)}</p>${button('Continue', 'live-confirm')}</div>`;
      if (location === 'confirm') content += `<div class="sheet-backdrop"><section class="consent-sheet" role="dialog" aria-labelledby="live-title"><h3 id="live-title">Share for ${durationText(duration)}?</h3><p>This connection can see location updates while sharing is active. You can stop sharing before the time ends.</p>${button('Start Sharing', 'live-start')}${button('Not now', 'live-duration', true)}</section></div>`;
    } else if (['active', 'stopped', 'expired', 'interrupted'].includes(location)) {
      const session = live();
      const titles = {active: 'Sharing for now.', stopped: 'You stopped sharing.', expired: 'Sharing has ended.', interrupted: 'Sharing was interrupted.'};
      const text = location === 'active' ? remainingText(session) : location === 'interrupted' ? 'We can’t confirm current updates. Check the status before continuing.' : 'No further location updates are shared.';
      content = (location === 'active' || location === 'interrupted' ? map() : '') + `<div class="location-copy"><h2>${titles[location]}</h2><p>${text}</p>${location === 'active' || location === 'interrupted' ? button('Stop sharing', 'live-stop') : button('Choose another sharing time', 'live-duration')}${location === 'interrupted' ? button('Check status', 'live-check', true) : ''}</div>`;
    } else content = map() + `<div class="location-copy"><h2>Your choice to share.</h2><p>Send this position once, or share updates for a limited time.</p>${button('Send Current Location', 'location-send')}${button('Share Live Location', 'live-duration', true)}<p class="location-privacy">A one-time location is a single snapshot. It does not keep tracking you.</p></div>`;
    if (['denied','unavailable','settings'].includes(location) && live()?.status === 'interrupted') content += button('Stop live sharing', 'live-stop');
    return bar('Share location') + `<section class="picker-screen location-picker">${content}<button class="picker-back" data-action="return-chat">Back to conversation</button></section>`;
  }

  function createSession(status = 'active') {
    const session = {id: `local-sharing-${++sequence}`, roomId: context.roomId, duration, remaining: status === 'expired' ? 0 : duration * 60, status};
    sessions.set(session.id, session); currentSession.set(context.roomId, session.id); return session;
  }

  function setScenario(kind, value) {
    if (!(kind === 'image' ? mediaStates : locationStates).some(([key]) => key === value)) return;
    if (kind === 'image') { media = value; selectedPhoto = null; if (value === 'camera-ask') cameraAccess = 'ask'; if (value === 'camera') cameraAccess = 'granted'; if (['camera-denied','camera-settings'].includes(value)) cameraAccess = 'denied'; }
    else {
      location = value;
      if (['active','expired','stopped','interrupted'].includes(value)) createSession(value);
      else if (['denied','unavailable'].includes(value) && live()?.status === 'active') live().status = 'interrupted';
    }
  }

  function action(name, api) {
    if (name === 'back') {
      const previous = context.kind === 'image' ? {settings:'denied', 'camera-ask':'granted', camera:'granted', 'camera-denied':'granted', 'camera-settings':'camera-denied'}[media] : {confirm:'duration', duration:'granted', settings:'denied'}[location];
      if (previous) { if (context.kind === 'image') media = previous; else location = previous; api.redraw(); return true; }
    }
    if (name === 'camera-request') { media = cameraAccess === 'granted' ? 'camera' : cameraAccess === 'denied' ? 'camera-denied' : 'camera-ask'; api.redraw(); return true; }
    if (name === 'camera-allow') cameraAccess = 'granted';
    const simple = {'photos-open':['media','granted'], 'photos-denied':['media','denied'], 'photos-settings':['media','settings'], 'camera-request':['media','camera-ask'], 'camera-allow':['media','camera'], 'camera-denied':['media','camera-denied'], 'camera-settings':['media','camera-settings'], 'location-allow':['location','granted'], 'location-denied':['location','denied'], 'location-settings':['location','settings'], 'live-duration':['location','duration'], 'live-confirm':['location','confirm']};
    if (simple[name]) { const [kind, value] = simple[name]; if (kind === 'media') media = value; else location = value; api.redraw(); return true; }
    if (name === 'camera-capture') { selectedPhoto = 0; media = 'granted'; api.redraw(); return true; }
    if (name === 'photo-send' && selectedPhoto !== null) { api.send({type:'photo', photo:selectedPhoto, text:'Photo'}); selectedPhoto = null; api.returnChat(); return true; }
    if (name === 'location-send' && location === 'granted') { api.send({type:'location', text:'A location shared once.'}); api.returnChat(); return true; }
    if (name === 'live-start' && location === 'confirm') { const session = createSession(); location = 'active'; api.send({type:'live-location', sharingId:session.id, text:'Live location'}); api.redraw(); return true; }
    if (name === 'live-stop' && live()) { live().status = 'stopped'; location = 'stopped'; api.redraw(); return true; }
    if (name === 'live-check' && live()) { location = live().remaining > 0 ? 'active' : 'expired'; live().status = location; api.redraw(); return true; }
    return false;
  }

  return {
    render(kind, ui) {
      const changed = context?.roomId !== ui.roomId || context?.kind !== kind;
      if (context?.kind === 'location') locationViews.set(context.roomId, {location, duration});
      if (context && context.roomId !== ui.roomId) selectedPhoto = null;
      context = {...ui, kind};
      if (kind === 'location' && changed) {
        const previous = locationViews.get(ui.roomId);
        location = previous?.location || 'ask'; duration = previous?.duration || 15;
      }
      return kind === 'image' ? renderMedia() : renderLocation();
    },
    action, photo, map,
    scenarios(kind) { return kind === 'image' ? mediaStates : locationStates; },
    scenario(kind) { return kind === 'image' ? media : location; },
    setScenario,
    selectPhoto(value) { if (['granted','limited'].includes(media) && Number.isInteger(value) && value >= 0 && value < 6 && (media !== 'limited' || [0,2].includes(value))) selectedPhoto = value; },
    selectDuration(value) { if (durations.some(([minutes]) => minutes === value)) duration = value; },
    active() { return context && location === 'active' && live()?.status === 'active'; },
    advance() { const session = live(); if (session?.status !== 'active') return; session.remaining = Math.max(0, session.remaining - 300); if (!session.remaining) { session.status = 'expired'; location = 'expired'; } },
    getSession(id) { return sessions.get(id); },
    reset() { media = 'ask'; location = 'ask'; cameraAccess = 'ask'; selectedPhoto = null; duration = 15; context = undefined; sessions.clear(); currentSession.clear(); locationViews.clear(); }
  };
})();
