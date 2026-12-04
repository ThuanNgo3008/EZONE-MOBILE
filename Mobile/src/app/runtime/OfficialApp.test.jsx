/* eslint-env jest */
import React from 'react';
import Renderer,{act} from 'react-test-renderer';
import OfficialApp from '../OfficialApp';
import {integrationHarness,ticks,http} from '../../features/chat/data/__tests__/integrationFixtures';
import {ROUTES} from '../navigation/routes';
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



test('verification resend handles HTTP errors, prevents duplicates and cannot restore social access', async () => {
 const h=integrationHarness();
 h.server.override=async url=>url.endsWith('/firebase-session/me')?http(403,{code:'email_verification_required',userId:'a'}):null;
 let finish;
 const resend=jest.fn(()=>new Promise(resolve=>{finish=resolve;}));
 const ports={integration:h,profile:jest.fn(),environment:{backend:'http://127.0.0.1:5999'},fetchImpl:resend};
 await act(async()=>{tree=Renderer.create(<OfficialApp createPorts={()=>ports}/>);await ticks();});
 const root=()=>tree.root.findByType('RootNavigator').props;
 await act(async()=>{await root().getScreenProps({route:{name:ROUTES.LOGIN}}).onSubmit({email:'a@example.invalid',password:'fixture'});await ticks();});
 expect(root().session.status).toBe('verificationRequired');
 const props=()=>root().getScreenProps({route:{name:ROUTES.EMAIL_VERIFICATION}});
 let pending;
 act(()=>{pending=props().onResend();props().onResend();});
 expect(resend).toHaveBeenCalledTimes(1);
 expect(props().busyAction).toBe('resend');
 await act(async()=>{finish(http(429,{}));await pending;});
 expect(props().error).toBeTruthy();
 expect(props().busyAction).toBeNull();
 expect(root().session.status).toBe('verificationRequired');
});
