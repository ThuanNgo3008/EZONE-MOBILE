/* eslint-env jest */
import { resolveSessionResponse } from '../responses';
import { createFirebaseSessionAdapter } from '../sessionAdapter';
test('only explicit subject-bound verification evidence enters the restricted branch',()=>{
 expect(resolveSessionResponse({status:403,body:{code:'email_verification_required',userId:'a'}},'a').status).toBe('verificationRequired');
 expect(resolveSessionResponse({status:403,body:{code:'email_verification_required',userId:'b'}},'a').status).toBe('accountIneligible');
 expect(resolveSessionResponse({status:403,body:{}},'a').status).toBe('accountIneligible');
});
test('returning unverified sign-in remains restricted and never saves eligible credentials',async()=>{
 const storage={readToken:jest.fn(async()=>null),saveToken:jest.fn(async()=>{}),clearToken:jest.fn(async()=>{})};
 const response=body=>({status:200,text:async()=>JSON.stringify(body)});
 const network=jest.fn().mockResolvedValueOnce(response({localId:'a',idToken:'test-only-token',refreshToken:'test-only-refresh',expiresIn:'3600'})).mockResolvedValueOnce({status:403,text:async()=>JSON.stringify({code:'email_verification_required',userId:'a'})});
 const adapter=createFirebaseSessionAdapter({apiKey:'fake-api-key',baseUrl:'http://127.0.0.1:5044/api',fetchImpl:network,storage});
 try {expect((await adapter.signIn({email:'local@eiu.edu.vn',password:'disposable'})).status).toBe('verificationRequired');expect(adapter.getNavigationSession().status).toBe('verificationRequired');expect(storage.saveToken).toHaveBeenCalledTimes(1);}finally{adapter.dispose();}
});
