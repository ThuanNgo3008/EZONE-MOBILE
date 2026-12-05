/* eslint-env jest */
import React from 'react';
import Renderer,{act} from 'react-test-renderer';
import OfficialApp from '../OfficialApp';
import {integrationHarness,ticks,http} from '../../features/chat/data/__tests__/integrationFixtures';
import {ROUTES} from '../navigation/routes';
import {translate} from '../../shared/i18n/core';
jest.mock('react-native',()=>({NativeModules:{},StatusBar:'StatusBar',StyleSheet:{create:styles=>styles},AppState:{currentState:'active',addEventListener:()=>({remove(){}})},I18nManager:{getConstants:()=>({localeIdentifier:'vi_VN'})}}));
jest.mock('@react-native-async-storage/async-storage',()=>({getItem:async()=>null,setItem:async()=>{}}));
jest.mock('react-native-safe-area-context',()=>({SafeAreaProvider:'SafeAreaProvider'}));
jest.mock('@react-navigation/native',()=>({NavigationContainer:'NavigationContainer'}));
jest.mock('../navigation/RootNavigator',()=>({__esModule:true,default:'RootNavigator'}));
jest.mock('../navigation/ChatRoutes',()=>({CHAT_ROUTE_COMPONENTS:{}}));
jest.mock('../navigation/MatchingRoutes',()=>({MATCHING_ROUTE_COMPONENTS:{}}));
jest.mock('../../features/chat/screens/VoiceVideoCallScreen',()=>({LiveCall:'LiveCall'}));
let tree;
afterEach(async()=>{if(tree)await act(async()=>{tree.unmount();await ticks();});tree=null;});
test('official root owns one container and real adapter actions protect login/logout branches',async()=>{
 const h=integrationHarness({enableModeration:true});const ports={integration:h,profile:jest.fn(async()=>({fullname:'Local',email:'local@example.invalid'})),environment:{backend:'http://127.0.0.1:5999'},fetchImpl:h.fetchImpl};
 await act(async()=>{tree=Renderer.create(<OfficialApp createPorts={()=>ports}/>);await ticks();});
 const root=()=>tree.root.findByType('RootNavigator').props;
 expect(tree.root.findAllByType('NavigationContainer')).toHaveLength(1);expect(root().session.status).toBe('signedOut');
 await act(async()=>{await root().getScreenProps({route:{name:ROUTES.LOGIN}}).onSubmit({email:'a@example.invalid',password:'fixture'});await ticks();});
 expect(root().session.status).toBe('authenticated');expect(ports.profile).toHaveBeenCalledTimes(1);
 await act(async()=>{await root().getScreenProps({route:{name:ROUTES.LOGOUT_CONFIRMATION}}).onConfirm();await ticks();});
 expect(root().session.status).toBe('signedOut');expect(h.store.getSnapshot().rooms).toEqual({});
});
test('configuration failure cannot load authenticated routes or start network services',async()=>{
 const factory=jest.fn(()=>{throw new Error('environment_unavailable');});
 await act(async()=>{tree=Renderer.create(<OfficialApp createPorts={factory}/>);await ticks();});
 expect(factory).toHaveBeenCalledTimes(1);expect(tree.root.findByType('RootNavigator').props.session.status).toBe('restoreUnavailable');expect(tree.root.findAllByType('NavigationContainer')).toHaveLength(1);
});



test('Firebase resend invokes one request and rate limiting stays in verification', async () => {
 const h=integrationHarness();
 let finish;
 const resend=jest.fn(()=>new Promise(resolve=>{finish=resolve;}));
 h.server.override=async url=>{
   if(url.endsWith('/firebase-session/me')) return http(403,{code:'email_verification_required',userId:'a'});
   if(url.includes('accounts:sendOobCode')) return resend();
   if(url.includes('accounts:lookup')) return http(200,{users:[{localId:'a',emailVerified:false}]});
   return null;
 };
 const ports={integration:h,profile:jest.fn(),environment:{backend:'http://127.0.0.1:5999'},fetchImpl:h.fetchImpl};
 await act(async()=>{tree=Renderer.create(<OfficialApp createPorts={()=>ports}/>);await ticks();});
 const root=()=>tree.root.findByType('RootNavigator').props;
 await act(async()=>{await root().getScreenProps({route:{name:ROUTES.LOGIN}}).onSubmit({email:'a@example.invalid',password:'fixture'});await ticks();});
 expect(root().session.status).toBe('verificationRequired');
 const props=()=>root().getScreenProps({route:{name:ROUTES.EMAIL_VERIFICATION}});
 let pending;
 await act(async()=>{pending=props().onResend();props().onResend();await ticks();});
 expect(resend).toHaveBeenCalledTimes(1);
 expect(props().busyAction).toBe('resend');
 await act(async()=>{finish(http(429,{}));await pending;});
 expect(props().error).toBe(translate('vi','verification.resendThrottled'));
 expect(props().resendCooldownSeconds).toBeGreaterThan(0);
 expect(root().session.status).toBe('verificationRequired');
 await act(async()=>{await props().onRefresh();await ticks();});
 expect(root().session.status).toBe('verificationRequired');
 expect(props().notice).toBe(translate('vi','verification.notVerified'));
});

test('registration requests Firebase email only after the new account reaches verification', async () => {
 const h=integrationHarness();
 const messages=[];
 h.server.override=async (url, request)=>{
   if(url.endsWith('/firebase-auth/register')) return http(200,{userId:'a',emailVerificationRequired:true,verificationEmailSent:false});
   if(url.endsWith('/firebase-session/me')) return http(403,{code:'email_verification_required',userId:'a'});
   if(url.includes('accounts:sendOobCode')) {
     messages.push(JSON.parse(request.body));
     return http(200,{email:'a@example.invalid'});
   }
   return null;
 };
 const ports={integration:h,profile:jest.fn(),environment:{backend:'http://127.0.0.1:5999'},fetchImpl:h.fetchImpl};
 await act(async()=>{tree=Renderer.create(<OfficialApp createPorts={()=>ports}/>);await ticks();});
 const root=()=>tree.root.findByType('RootNavigator').props;
 await act(async()=>{await root().getScreenProps({route:{name:ROUTES.REGISTER}}).onSubmit({email:'a@example.invalid',password:'fixture'});await ticks();});
 expect(root().session.status).toBe('verificationRequired');
 expect(messages).toEqual([expect.objectContaining({requestType:'VERIFY_EMAIL',idToken:expect.any(String)})]);
 expect(messages[0]).not.toHaveProperty('email');
 expect(root().getScreenProps({route:{name:ROUTES.EMAIL_VERIFICATION}}).notice).toBe(translate('vi','verification.resendRequested'));
});
