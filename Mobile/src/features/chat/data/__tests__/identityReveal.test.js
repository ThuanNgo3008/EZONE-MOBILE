import { integrationHarness, http, ticks } from './integrationFixtures';
import { deferred } from './fixtures';
import { revealAccess } from '../../integration/revealAccess';
import { disclosedIdentity, roomPartnerIdentity } from '../../components/presentationAccess';
const owners = [];
const view = (overrides = {}) => ({
  roomId: 'room-a',
  status: 'Anonymous',
  epoch: 0,
  revision: 0,
  ownConsented: false,
  partnerConsented: false,
  policyVersion: 'registered-profile-name-v2',
  ownDisplayName: 'Registered Fixture',
  nameVersion: 'A'.repeat(64),
  partnerProfile: null,
  ...overrides,
});
async function setup() {
  const h = integrationHarness({ enableReveal: true });
  owners.push(h);
  await h.signIn();
  return h;
}
afterEach(async () => {
  for (const h of owners.splice(0)) await h.dispose();
});
test('one-sided response never exposes injected identity; mutual response allowlists just displayName', async () => {
  const h = await setup();
  h.server.override = url =>
    url.endsWith('/reveal')
      ? http(
          200,
          view({
            status: 'Pending',
            partnerConsented: true,
            partnerProfile: { displayName: 'MUST NOT SHOW', email: 'private' },
          }),
        )
      : undefined;
  await h.store.loadRoom('room-a');
  await h.store.loadReveal('room-a');
  expect(
    h.store.getSnapshot().reveals['room-a'].value.partnerProfile,
  ).toBeNull();
  h.server.override = url =>
    url.endsWith('/reveal')
      ? http(
          200,
          view({
            status: 'Revealed',
            ownConsented: true,
            partnerConsented: true,
            revision: 2,
            partnerProfile: {
              displayName: 'Chosen Alias',
              email: 'private',
              userId: 'private',
            },
          }),
        )
      : undefined;
  await h.store.loadReveal('room-a');
  const snapshot = h.store.getSnapshot();
  expect(snapshot.reveals['room-a'].value.partnerProfile).toEqual({
    displayName: 'Chosen Alias',
  });
  expect(
    revealAccess(snapshot.rooms['room-a'].room, snapshot.reveals['room-a']),
  ).toMatchObject({
    revealStatus: 'confirmed',
    identity: { displayName: 'Chosen Alias' },
    capabilities: { voiceCall: false, imageSharing: false },
  });
});
test('approval uses current room epoch and session-owned strict body; ambiguous POST never retries', async () => {
  const h = await setup();
  h.server.override = (url, request) =>
    url.endsWith('/reveal')
      ? http(200, view({ epoch: 3 }))
      : url.endsWith('/reveal/consent')
      ? http(503, {})
      : undefined;
  await h.store.loadReveal('room-a');
  await expect(
    h.store.changeReveal('room-a', 'consent', 'A'.repeat(64)),
  ).rejects.toMatchObject({ code: 'reveal_uncertain' });
  const calls = h.fetchImpl.mock.calls.filter(([url]) =>
    url.endsWith('/reveal/consent'),
  );
  expect(calls).toHaveLength(1);
  expect(JSON.parse(calls[0][1].body)).toEqual({
    epoch: 3,
    policyVersion: 'registered-profile-name-v2',
    nameVersion: 'A'.repeat(64),
  });
  expect(h.store.getSnapshot().reveals['room-a'].value).toBeNull();
  await h.store.changeReveal('room-a', 'consent', 'Again');
  expect(
    h.fetchImpl.mock.calls.filter(([url]) => url.endsWith('/reveal/consent')),
  ).toHaveLength(1);
});
test('v3 submits explicit field names and exposes only the server-authorized partner projection', async () => {
  const h = await setup();
  const policyVersion = 'registered-profile-details-v3';
  const ownProfile = { displayName: 'Registered Fixture', majorCode: 'CIT', birthYear: 2001 };
  h.server.override = url =>
    url.endsWith('/reveal/consent')
      ? http(200, view({
          policyVersion, ownProfile, status: 'Revealed', ownConsented: true, partnerConsented: true,
          disclosedFields: ['displayName', 'birthYear', 'email'],
          partnerProfile: { displayName: 'Partner Fixture', majorCode: 'BBS', birthYear: 2002, email: 'private' },
        }))
      : url.endsWith('/reveal') ? http(200, view({ policyVersion, ownProfile })) : undefined;
  await h.store.loadRoom('room-a');
  await h.store.loadReveal('room-a');
  expect(h.store.getSnapshot().reveals['room-a'].value.ownProfile).toEqual(ownProfile);
  await h.store.changeReveal('room-a', 'consent', 'A'.repeat(64), 0, ['displayName', 'majorCode']);
  const request = h.fetchImpl.mock.calls.find(([url]) => url.endsWith('/reveal/consent'))[1];
  expect(JSON.parse(request.body)).toMatchObject({ policyVersion, fields: ['displayName', 'majorCode'] });
  const snapshot = h.store.getSnapshot();
  const access = revealAccess(snapshot.rooms['room-a'].room, snapshot.reveals['room-a']);
  expect(access.identity).toEqual({ displayName: 'Partner Fixture', birthYear: 2002 });
  expect(access.disclosedFields).toEqual(['displayName', 'birthYear']);
});
test('v5 shares the current avatar after mutual Reveal without making photo a consent field', async () => {
  const h = await setup();
  const profilePhoto = 'data:image/jpeg;base64,/9j/';
  const policyVersion = 'registered-profile-visual-v5';
  const ownProfile = { displayName: 'Registered Fixture', cohort: 'K23', profilePhoto };
  let partnerPhoto = profilePhoto;
  const revealed = () => view({
    policyVersion, ownProfile, status: 'Revealed', ownConsented: true, partnerConsented: true,
    disclosedFields: ['displayName', 'cohort', 'profilePhoto'],
    partnerProfile: { displayName: 'Partner Fixture', cohort: 'K24', birthYear: 2002, profilePhoto: partnerPhoto },
  });
  h.server.override = url => url.endsWith('/reveal/consent') ? http(200, revealed()) :
    url.endsWith('/reveal') ? http(200, view({ policyVersion, ownProfile })) : undefined;
  await h.store.loadRoom('room-a');
  await h.store.loadReveal('room-a');
  const fields = ['displayName', 'cohort'];
  await h.store.changeReveal('room-a', 'consent', 'A'.repeat(64), 0, fields);
  const request = h.fetchImpl.mock.calls.find(([url]) => url.endsWith('/reveal/consent'))[1];
  expect(JSON.parse(request.body)).toMatchObject({ fields, policyVersion });
  expect(JSON.parse(request.body).fields).not.toContain('profilePhoto');
  expect(h.store.getSnapshot().reveals['room-a'].value.partnerProfile).toEqual({
    displayName: 'Partner Fixture', cohort: 'K24', profilePhoto,
  });
  expect(h.store.getSnapshot().reveals['room-a'].value.ownProfile.profilePhoto).toBe(profilePhoto);
  const revealedRoom = { roomId: 'room-a', status: 'Active', myRole: 'User1', partnerNickname: 'fox' };
  const revealedAccess = revealAccess(revealedRoom, h.store.getSnapshot().reveals['room-a']);
  expect(disclosedIdentity(revealedRoom, revealedAccess).profilePhoto).toBe(profilePhoto);
  expect(roomPartnerIdentity(revealedRoom, revealedAccess)).toMatchObject({
    revealed: true, photo: profilePhoto,
  });
  partnerPhoto = 'data:image/jpeg;base64,/9j/AAAA';
  h.server.override = url => url.endsWith('/reveal') ? http(200, revealed()) : undefined;
  await h.store.loadReveal('room-a');
  expect(h.store.getSnapshot().reveals['room-a'].value.partnerProfile).toEqual({
    displayName: 'Partner Fixture', cohort: 'K24', profilePhoto: partnerPhoto,
  });
  partnerPhoto = null;
  await h.store.loadReveal('room-a');
  expect(h.store.getSnapshot().reveals['room-a'].value.partnerProfile).toEqual({
    displayName: 'Partner Fixture', cohort: 'K24',
  });
});

test('older mutual Reveals receive current avatars while incomplete Reveal never exposes photos', async () => {
  const h = await setup();
  const photo = 'data:image/jpeg;base64,/9j/AAAA';
  const policyVersion = 'registered-profile-name-v2';
  h.server.override = url => url.endsWith('/reveal')
    ? http(200, view({
      policyVersion, status: 'Pending', ownConsented: true, partnerConsented: false,
      disclosedFields: ['displayName', 'profilePhoto'],
      partnerProfile: { displayName: 'Must stay hidden', profilePhoto: photo },
    }))
    : undefined;
  await h.store.loadRoom('room-a');
  await h.store.loadReveal('room-a');
  expect(h.store.getSnapshot().reveals['room-a'].value.partnerProfile).toBeNull();

  h.server.override = url => url.endsWith('/reveal')
    ? http(200, view({
      policyVersion, status: 'Revealed', ownConsented: true, partnerConsented: true,
      disclosedFields: ['displayName', 'profilePhoto'],
      ownProfile: { displayName: 'Registered Fixture', profilePhoto: photo },
      partnerProfile: { displayName: 'Partner Fixture', profilePhoto: photo },
    }))
    : undefined;
  await h.store.loadReveal('room-a');
  expect(h.store.getSnapshot().reveals['room-a'].value.partnerProfile).toEqual({
    displayName: 'Partner Fixture', profilePhoto: photo,
  });
  expect(h.store.getSnapshot().reveals['room-a'].value.ownProfile).toEqual({
    displayName: 'Registered Fixture', profilePhoto: photo,
  });
});
test('late identity after logout/account switch is fenced and drafts clear only at account boundary', async () => {
  const h = await setup(),
    pending = deferred();
  h.store.setDraft('room-a', 'Draft A');
  h.store.setDraft('room-b', 'Draft B');
  h.server.override = url =>
    url.endsWith('/reveal') ? pending.promise : undefined;
  const work = h.store.loadReveal('room-a');
  await ticks();
  await h.session.signOut();
  await h.signIn('b');
  pending.resolve(
    http(
      200,
      view({
        status: 'Revealed',
        ownConsented: true,
        partnerConsented: true,
        partnerProfile: { displayName: 'Old account' },
      }),
    ),
  );
  await work;
  expect(h.store.getSnapshot().reveals).toEqual({});
  expect(h.store.getSnapshot().drafts).toEqual({});
});
test('restriction removes reveal data without destroying authorized anonymous chat history', async () => {
  const h = await setup();
  await h.store.loadMessages('room-a');
  h.server.override = url =>
    url.endsWith('/reveal')
      ? http(423, { code: 'chat_restricted' })
      : undefined;
  await expect(h.store.loadReveal('room-a')).rejects.toMatchObject({
    code: 'chat_restricted',
  });
  expect(h.store.getSnapshot().transcripts['room-a'].messages).toHaveLength(1);
  expect(h.store.getSnapshot().reveals['room-a'].value).toBeNull();
});
test('room-scoped hints reconcile REST, ignore duplicate/stale/foreign events and recover after reconnect', async () => {
  const h = await setup();
  let current = view();
  h.server.override = url =>
    url.endsWith('/reveal') ? http(200, current) : undefined;
  const watcher = h.connection.watchRoom('room-a');
  await h.connection.start();
  await watcher.ready;
  const connection = h.connections[0];
  expect(h.connections).toHaveLength(1);
  const before = h.fetchImpl.mock.calls.length;
  connection.emit('IdentityRevealChanged', {
    roomId: 'room-b',
    revision: 1,
    epoch: 0,
  });
  connection.emit('IdentityRevealChanged', {
    roomId: 'room-a',
    revision: 0,
    epoch: 0,
  });
  await ticks();
  expect(h.fetchImpl.mock.calls.length).toBe(before);
  current = view({
    status: 'Revealed',
    ownConsented: true,
    partnerConsented: true,
    revision: 2,
    partnerProfile: { displayName: 'Authorized Alias' },
  });
  connection.emit('IdentityRevealChanged', {
    roomId: 'room-a',
    revision: 2,
    epoch: 0,
    identity: { displayName: 'IGNORE EVENT' },
  });
  await ticks();
  expect(
    h.store.getSnapshot().reveals['room-a'].value.partnerProfile.displayName,
  ).toBe('Authorized Alias');
  connection.lifecycle.reconnecting();
  connection.lifecycle.reconnected();
  await ticks();
  expect(h.store.getSnapshot().reveals['room-a'].value.status).toBe('Revealed');
  watcher.release();
  await h.session.signOut();
  connection.emit('IdentityRevealChanged', {
    roomId: 'room-a',
    revision: 3,
    epoch: 0,
  });
  await ticks();
  expect(h.store.getSnapshot().reveals).toEqual({});
});
test('drafts remain scoped across screens and confirmation cannot clear a newer edit', async () => {
  const h = await setup();
  h.store.setDraft('room-a', 'Original');
  h.store.setDraft('room-b', 'Other room');
  h.store.setDraft('room-a', 'New edit');
  h.store.setDraft('room-a', '', 'Original');
  expect(h.store.getSnapshot().drafts).toEqual({
    'room-a': 'New edit',
    'room-b': 'Other room',
  });
});


test('background refresh is not submission; queued consent cannot cross a cancellation epoch',async()=>{
 const h=await setup();let body=view();h.server.override=(url)=>url.endsWith('/reveal')?http(200,body):undefined;await h.store.loadReveal('room-a');
 const pending=deferred();h.server.override=url=>url.endsWith('/reveal')?pending.promise:undefined;
 const refreshing=h.store.loadReveal('room-a');await ticks();expect(h.store.getSnapshot().reveals['room-a'].mutating).not.toBe(true);
 const approving=h.store.changeReveal('room-a','consent','Chosen Alias',0);pending.resolve(http(200,view({epoch:1,revision:1})));await refreshing;expect(await approving).toEqual({accepted:false});
 expect(h.fetchImpl.mock.calls.filter(([url])=>url.endsWith('/reveal/consent'))).toHaveLength(0);
});
