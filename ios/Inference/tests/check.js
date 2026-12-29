// No browser, microphone, network, server or sound playback.
(async () => {
  const assert = (ok,message) => { if (!ok) throw Error(message); };
  const invalid = path => {
    try { __dittyORT(path,{}); }
    catch (error) { return error instanceof Error; }
    return false;
  };
  assert(invalid('/tmp/other.onnx'),'absolute model path');
  assert(invalid('backend/singers/diffsinger/voices/nishiren/../outside.onnx'),'parent model path');
  assert(__dittyReadBytes('backend/src/render.js')===null,'unapproved binary read');
  {
    const font = __dittyReadBytes('backend/instruments/generaluser-gs/GeneralUser-GS.sf2');
    assert(font instanceof Uint8Array && String.fromCharCode(...font.slice(0,4))==='RIFF','instrument buffer');
  }
  // Force a non-zero view offset and verify that the singer is audible
  // before adding the band. A WAV header alone cannot prove either.
  const predict = __dittyORT;
  let voiced = 0;
  globalThis.__dittyORT = (file, feeds) => {
    if (feeds.tokens) {
      const tokens = feeds.tokens, data = new BigInt64Array(tokens.size+1);
      data[0] = 123456789n;
      data.set(tokens.data,1);
      feeds = {...feeds,tokens:{...tokens,data:data.subarray(1)}};
    }
    const result = predict(file,feeds);
    if (result.waveform?.data.some(sample=>Math.abs(sample)>.01)) voiced++;
    return result;
  };
  const request = async path => {
    const reply = JSON.parse(await DittyEngine.request(JSON.stringify({path})));
    assert(reply.status===200,path+' failed ('+reply.status+'): '+reply.text);
    return reply;
  };
  for (const path of routes.length ? routes : [
    '/song/play.wav?song=textmeback&text=Text+me+back&voice=pop',
    '/song/play.wav?song=textmeback&text=Text+me+back&voice=tenor',
  ]) {
    const start = Date.now(), before = voiced;
    const reply = await request(path);
    if (reply.base64) {
      if (!routes.length) assert(voiced>before,'no audible vocal in '+path);
      assert(reply.base64.startsWith('UklG') && reply.base64.length>100000,'empty or invalid WAV');
      const id = reply.headers['X-Render-Id'];
      const copy = await request('/song/play/'+id+'.wav');
      assert(copy.base64===reply.base64,'cached take differs');
      __dittyLog(path+' OK '+Math.round((Date.now()-start)/100)/10+' s, '+reply.base64.length+' base64 chars');
    } else {
      __dittyLog(path+' OK '+reply.text.slice(0,240));
    }
  }
})().then(()=>finish(true),error=>{
  __dittyLog(String(error)+'\n'+error.stack);
  finish(false);
});
