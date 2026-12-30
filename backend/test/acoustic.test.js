import test from 'node:test';
import assert from 'node:assert/strict';
import ensemble from '../assets/classic/ensemble.json' with {type:'json'};
import { compileSingers, predictFrames } from '../src/synth/acoustic.js';
import { spectrum } from '../src/synth/spectrum.js';

const singers = compileSingers(ensemble);
const singer = singers.pop;

test('/v/ keeps more friction after a short vowel than a sustained one',()=>{
  for (const voice of Object.values(singers)) {
    const pitch = new Float32Array(100).fill(voice.reference);
    const friction = length=>{
      const {air} = spectrum(voice,pitch,[
        {phone:'ah',start:40-length,stop:40},
        {phone:'v',start:40,stop:60},
        {phone:'iy',start:60,stop:100},
      ]);
      // Omit the boundaries where smoothing blends adjacent sounds.
      const width = voice.bands.length;
      return Math.hypot(...air.subarray(44*width,56*width));
    };
    const short = friction(20), medium = friction(24), held = friction(28);
    assert.ok(short>medium && medium>held,voice.id);
    assert.ok(held>.25*short && held<.55*short,voice.id);
  }
});

test('a vowel sustains voicing into /v/ without masking a fresh onset',()=>{
  for (const id of ['tenor','pop','indie','belt','opera']) {
    const voice = singers[id];
    const voicing = joined => {
      const segments = [{phone:'v',start:40,stop:64},{phone:'iy',start:64,stop:120}];
      if (joined) segments.unshift({phone:'aa',start:0,stop:40});
      const pitch = new Float32Array(120).fill(voice.reference);
      const frame = spectrum(voice,pitch,segments);
      // Compare harmonic and noise amplitudes 10–45 ms after closure.
      const level = (data,width)=>Math.hypot(...data.slice(42*width,49*width));
      return level(frame.amplitudes,voice.order)/level(frame.air,voice.bands.length);
    };
    const onset = voicing(false);
    assert.ok(voicing(true)>1.5*onset,id);
    assert.ok(onset>1 && onset<10,id);
    if (id==='tenor') assert.ok(onset<3,'keep the audible Tenor attack');
  }
});

function predict(phones,pitch=392,singer=singers.pop) {
  const length = 36;
  const frequency = new Float32Array(phones.length*length).fill(pitch);
  const result = [];
  const pieces = phones.map((phone,i)=>({phone,start:i*length,stop:(i+1)*length}));
  predictFrames(singer,frequency,pieces,(i,y,segment,u)=>{
    assert.ok(u>0 && u<1);
    assert.ok(i>=segment.start && i<segment.stop);
    assert.equal(y.length,2+singer.order+singer.bands.length);
    assert.ok(y.every(Number.isFinite));
    result[i]=y.slice();
  });
  return result;
}

test('the compact singer conditions a vowel on context, pitch and elapsed time',()=>{
  const isolated = predict(['sp','ay','sp']);
  const afterNasal = predict(['m','ay','sp']);
  const beforeStop = predict(['sp','ay','t']);
  assert.deepEqual(isolated,predict(['sp','ay','sp']));
  assert.notDeepEqual(isolated[36],afterNasal[36]);
  assert.notDeepEqual(isolated[71],beforeStop[71]);
  assert.notDeepEqual(isolated[39],isolated[68]);
  assert.notDeepEqual(isolated[54],predict(['sp','ay','sp'],465)[54]);
  assert.equal(isolated[35],undefined);
  assert.equal(isolated[72],undefined);
});

test('she and see have distinct noise bands before the same vowel',()=>{
  function middleBand(singer,phone) {
    const pitch = new Float32Array(80).fill(singer.reference);
    const {bands,air} = spectrum(singer,pitch,[
      {start:0,stop:16,phone:'sp'}, {start:16,stop:32,phone}, {start:32,stop:80,phone:'iy'},
    ]);
    // Integrate over the centre of the consonant. The upper frequency
    // bands are wider, so a bin count alone would bias this toward /sh/.
    let total = 0, middle = 0;
    for (let k=0; k<bands.length; k++) {
      const width = (bands[k+1] ?? 17500)-(bands[k-1] ?? 75);
      for (let i=19; i<29; i++) {
        const power = width*air[i*bands.length+k]**2;
        total += power;
        if (bands[k]>1900 && bands[k]<4500) middle += power;
      }
    }
    return middle/total;
  }
  for (const singer of [singers.pop, singers.tenor, singers.light, singers.alto]) {
    assert.ok(middleBand(singer,'sh')>.47,singer.id);
    assert.ok(middleBand(singer,'s')<.3,singer.id);
  }
  assert.ok(middleBand(singers.pop,'f')>middleBand(singers.pop,'s'));
});

test('every articulated phone has a finite, correctly sized prediction',()=>{
  const frames=predict(singer.phones);
  assert.equal(frames.filter(Boolean).length,36*(singer.phones.length-2));
  const [vowel,hiss] = ['aa','s'].map(p=>predict([p])[17]);
  assert.ok(vowel[0]>hiss[0]+1);
  assert.ok(hiss[1]-hiss[0]>vowel[1]-vowel[0]);
});

test('ten timbres share a single network and predict distinct spectra at the same pitch',()=>{
  const outputs = new Set();
  assert.equal(Object.keys(singers).length,10);
  for (const voice of Object.values(singers)) {
    assert.equal(voice.network,singer.network);
    const frames = predict(['s','ae','m'],311,voice);
    outputs.add(frames[54].slice(0,12).map(x=>Math.round(x*100)).join());
  }
  assert.equal(outputs.size,10);
});

test('book keeps its rounded vowel and boy moves from an open to a close vowel',()=>{
  for (const [id,voice] of Object.entries(singers)) {
    const vowel = phone=>predict([phone],voice.reference,voice);
    const book=vowel('uh'), boot=vowel('uw'), beet=vowel('iy');
    const boy=vowel('oy'), law=vowel('ao');
    // Compare the log levels of the first twelve harmonics. Using the
    // same instant in both sounds controls for attack and release.
    const distance = (a,b,i)=>a[i].subarray(2,14).reduce((sum,v,j)=>sum+(v-b[i][2+j])**2,0);
    assert.ok(distance(book,boot,18)<distance(book,beet,18),id);
    assert.ok(distance(book,boot,18)>.05,id);
    assert.ok(distance(boy,law,8)<distance(boy,beet,8),id);
    assert.ok(distance(boy,law,31)>distance(boy,beet,31),id);
  }
});

test('a held vowel in “my” turns towards the second sound later than a short one',()=>{
  const trajectory = (voice, length, phone) => {
    const frames = [];
    const pitch = new Float32Array(length).fill(voice.reference);
    predictFrames(voice,pitch,[{phone,start:0,stop:length}],(i,y)=>frames.push(y.slice(2,14)));
    return frames;
  };
  const distance = (x,y)=>Math.sqrt(x.reduce((acc,v,i)=>acc+(v-y[i])**2,0));
  const openness = (voice,length) => {
    const [glide,open,close] = ['ay','aa','ih'].map(p=>trajectory(voice,length,p));
    return position=>{
      const i = Math.floor(position*length);
      return distance(glide[i],close[i])-distance(glide[i],open[i]);
    };
  };
  for (const voice of [singers.pop,singers.tenor,singers.opera,singers.light]) {
    const short = openness(voice,28), held = openness(voice,132);
    for (const line of [short,held]) {
      assert.ok(line(.11)>0,voice.id);
      assert.ok(line(.93)<0,voice.id);
    }
    assert.ok(held(.7)>short(.7),voice.id);
  }
});

test('the decoder rejects mismatched dimensions and overlapping phonemes',()=>{
  const first=ensemble.layers[0];
  const profile=ensemble.profiles[0];
  const invalid=patch=>()=>compileSingers({...ensemble,...patch});
  assert.throws(invalid({version:2}),/format/);
  assert.throws(invalid({phones:[...ensemble.phones].reverse()}),/format/);
  assert.throws(invalid({layers:[{...first,weights:'AA=='}]}),/layer/);
  assert.throws(invalid({knots:ensemble.knots.slice(1)}),/spectrum/);
  assert.throws(invalid({knots:[100,100]}),/format/);
  assert.throws(invalid({bands:[200,20]}),/format/);
  assert.throws(invalid({profiles:ensemble.profiles.map(()=>profile)}),/profile/);
  assert.throws(invalid({profiles:[{...profile,order:0},...ensemble.profiles.slice(1)]}),/profile/);
  assert.throws(()=>predict(['unrecognized']),/phoneme/);
  const repeated = {phone:'sp',start:0,stop:1};
  assert.throws(()=>predictFrames(singer,[392,392],[repeated,repeated],()=>{}),/timing/);
});

test('lower voices ease the hiss of a short /v/ without weakening sustained /v/',()=>{
  for (const voice of Object.values(singers).filter(v=>v.lower)) {
    const level=length=>{
      const {air}=spectrum(voice,new Float32Array(120).fill(voice.reference),[
        {phone:'ah',start:0,stop:20},
        {phone:'v',start:20,stop:20+length},
        {phone:'iy',start:20+length,stop:120},
      ]);
      // Compare equal-duration levels, excluding four transition frames at each edge.
      const width=voice.bands.length;
      return Math.hypot(...air.subarray(24*width,(16+length)*width))/Math.sqrt(length-8);
    };
    const held=level(34);
    const relative=n=>20*Math.log10(level(n)/held);
    assert.ok(relative(20)<-1 && relative(20)>-2,voice.id);
    assert.ok(relative(27)<-.4 && relative(27)>-1,voice.id);
    assert.ok(Math.abs(relative(40))<.4,voice.id);
  }
});

test('/f/ keeps high-band hiss below its lower noise bands across singers',()=>{
  for (const voice of Object.values(singers)) {
    const {air} = spectrum(voice,new Float32Array(60).fill(voice.reference),
      [{phone:'f',start:0,stop:60}]);
    const bands = voice.bands;
    const energy = include=>bands.reduce((sum,hz,j)=>
      sum+(include(hz) ? air[30*bands.length+j]**2 : 0),0);
    const ratio = energy(hz=>hz>=5400)/energy(hz=>hz<=1800);
    assert.ok(ratio>.005 && ratio<.2,voice.id);
  }
});

test('Tenor and Indie soften the upper hiss of /t/ while Belt keeps its bite',()=>{
  for (const id of ['tenor','indie','belt']) {
    const voice = singers[id];
    const {air} = spectrum(voice,new Float32Array(60).fill(voice.reference),[
      {phone:'t',start:0,stop:20},{phone:'iy',start:20,stop:60},
    ]);
    const bands = voice.bands;
    const energy = include=>bands.reduce((sum,hz,j)=>
      sum+(include(hz) ? air[16*bands.length+j]**2 : 0),0);
    const ratio = energy(hz=>hz>=6000)/energy(hz=>hz<=3000);
    assert.ok(id==='belt' ? ratio>.4 : ratio>.09 && ratio<.22,id);
  }
});

test('Opera rounds the upper harmonics on held /iy/ without darkening quick vowels',()=>{
  const voice = singers.opera;
  function balance(n) {
    const {amplitudes:a} = spectrum(voice,new Float32Array(n).fill(250),
      [{phone:'iy',start:0,stop:n}]);
    const i = voice.order*n/2;
    return 20*Math.log10(Math.hypot(a[i+10],a[i+11])/Math.hypot(a[i],a[i+1]));
  }
  assert.ok(Math.abs(balance(20)+11.5)<.5);
  assert.ok(Math.abs(balance(40)+7.6)<.5);
});

test('Opera reinforces the third harmonic of held /uw/ only near its resonance',()=>{
  const voice = singers.opera;
  function balance(hz) {
    const {amplitudes:a} = spectrum(voice,new Float32Array(80).fill(hz),
      [{phone:'uw',start:0,stop:80}]);
    const i = voice.order*40;
    return 20*Math.log10(a[i+2]/a[i]);
  }
  assert.ok(Math.abs(balance(200)+23.85)<.5);
  assert.ok(Math.abs(balance(305)+12.93)<.5);
  assert.ok(Math.abs(balance(390)+15.23)<.5);
});

test('Opera and Indie retain the body of /s/ with less high hiss',()=>{
  for (const id of ['opera','indie','tenor']) {
    const voice = singers[id];
    const {air} = spectrum(voice,new Float32Array(60).fill(voice.reference),[
      {phone:'s',start:0,stop:20},{phone:'iy',start:20,stop:60},
    ]);
    const bands = voice.bands;
    const level = include=>Math.sqrt(bands.reduce((sum,hz,j)=>
      sum+(include(hz) ? air[10*bands.length+j]**2 : 0),0));
    const top = level(hz=>hz>=7000);
    if (id==='tenor') assert.ok(top>.006);
    else {
      assert.ok(top>.0025 && top<.0045,id);
      assert.ok(level(hz=>hz<=3500)>.008,id);
    }
  }
});

test('brief /z/ softens upper hiss and returns to the sustained balance by 70 ms',()=>{
  const voice=singers.opera;
  function balance(length) {
    const {air,bands}=spectrum(voice,new Float32Array(60).fill(voice.reference),[
      {phone:'iy',start:0,stop:20},
      {phone:'z',start:20,stop:20+length},
      {phone:'g',start:20+length,stop:60},
    ]);
    const offset=(20+length/2)*bands.length;
    const level=include=>Math.sqrt(bands.reduce((sum,hz,j)=>
      sum+(include(hz) ? air[offset+j]**2 : 0),0));
    return 20*Math.log10(level(hz=>hz>=5000)/level(hz=>hz<=2000));
  }
  assert.ok(Math.abs(balance(10)+5.67)<.4);
  assert.ok(Math.abs(balance(12)+3.30)<.4);
  assert.ok(Math.abs(balance(14)+1.08)<.4);
});
