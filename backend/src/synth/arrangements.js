import { bassRoot, chordVoicing, fifthOf, guitarVoicing } from './voicings.js';

// General MIDI programs are zero-based. Levels are RMS targets while a
// section is playing. Slow instruments start slightly ahead of the grid.
const kit = (program,level) => ({gm:[128,program],level});
const part = (program,level,highpass=0,ahead=0) => ({gm:[0,program],level,highpass,ahead});

export const ARRANGEMENTS = {
  dance: {
    parts: {
      drums:kit(26,.16), bass:part(38,.097), keys:part(2,.064,170),
      guitar:part(28,.042,270), pad:part(90,.038,240,.04),
    },
    reverb:.08, sidechain:.41, crash:92, bar:dance,
  },
  bounce: {
    parts: {
      drums:kit(26,.22), bass:part(38,.119), keys:part(5,.013,210),
      chime:part(12,.010,450),
    },
    reverb:.018, sidechain:.025, bar:bounce,
  },
  nighttrain: {
    parts: {
      drums:kit(0,.168), bass:part(34,.102,0,.008),
      guitar:part(25,.055,160,.009), keys:part(4,.044,200,.004),
      pad:part(89,.038,230,.049),
    },
    reverb:.087, sidechain:.24, bar:nightTrain,
  },
  orchestra: {
    parts: {
      drums:kit(48,.036), bass:part(43,.064,0,.015),
      bows:part(48,.093,185,.023), horns:part(60,.030,145,.051),
      short:part(45,.061,135,.009), timpani:part(47,.027),
    },
    reverb:.139, crash:38, bar:orchestra,
  },
  breakbeat: {
    parts: {
      drums:kit(25,.165), bass:part(39,.096), keys:part(5,.065,175),
      plucks:part(45,.046,250),
    },
    reverb:.075, sidechain:.24, crash:74, bar:breakbeat,
  },
  swing: {
    parts: {
      drums:kit(40,.11), bass:part(32,.09,0,.012), piano:part(0,.058,180),
      guitar:part(26,.045,220), brass:part(59,.037,280,.014),
    },
    reverb:.15, crash:60, bar:swing,
  },
  march: {
    parts: {
      drums:kit(48,.115), bass:part(58,.09,0,.014), brass:part(61,.066,140,.017),
      winds:part(72,.028,340,.014), horns:part(60,.048,130,.048),
    },
    reverb:.17, crash:94, bar:march,
  },
  sabbath: {
    parts: {
      drums:kit(48,.069), bass:part(43,.083,0,.018), horns:part(60,.061,110,.035),
      violins:part(44,.042,275,.026), plucks:part(45,.061,185), timpani:part(47,.078),
    },
    reverb:.223, crash:76, bar:sabbath,
  },
  organ: {
    parts: {
      drums:kit(48,.098), bass:part(19,.074,0,.02), pipes:part(19,.085,135,.022),
      bells:part(14,.034,240), strings:part(44,.045,130,.035), timpani:part(47,.079),
    },
    reverb:.245, crash:71, bar:organ,
  },
  chamber: {
    parts: {
      drums:kit(48,.045), bass:part(43,.078,0,.02), bows:part(48,.089,145,.033),
      plucks:part(45,.052,175), keys:part(6,.045,260),
    },
    reverb:.185, crash:56, bar:chamber,
  },
  ranchera: {
    parts: {
      drums:kit(0,.097), bass:part(32,.092,0,.011), guitar:part(24,.078,135,.008),
      trumpet:part(56,.044,205,.018), strings:part(40,.033,200,.028),
    },
    reverb:.13, crash:62, bar:ranchera,
  },
  klezmer: {
    parts: {
      drums:kit(48,.091), bass:part(58,.089,0,.012), accordion:part(21,.064,150,.014),
      fiddle:part(110,.045,245,.021), plucks:part(45,.042,170),
    },
    reverb:.15, crash:51, bar:klezmer,
  },
  tango: {
    parts: {
      drums:kit(40,.045), bass:part(43,.085,0,.02), reeds:part(23,.076,120,.016),
      piano:part(0,.058,150), violins:part(40,.044,210,.032),
    },
    reverb:.135, crash:0, bar:tango,
  },
  habanera: {
    parts: {
      drums:kit(32,.079), bass:part(43,.088,0,.026), strings:part(45,.078,135),
      reeds:part(23,.056,155,.01), guitar:part(24,.043,180,.009),
    },
    reverb:.155, crash:46, bar:habanera,
  },
  island: {
    parts: {
      drums:kit(0,.093), bass:part(33,.085), guitar:part(24,.071,180,.008),
      mallets:part(12,.05,220), pad:part(89,.036,190,.06),
    },
    reverb:.16, crash:59, bar:island,
  },
  lullaby: {
    parts: {
      drums:kit(40,.019), bass:part(42,.074,0,.036), harp:part(46,.065,170,.005),
      box:part(10,.038,250), strings:part(49,.058,120,.08),
    },
    reverb:.21, crash:0, bar:lullaby,
  },
  ballad: {
    parts: {
      drums:kit(40,.073), bass:part(32,.077,0,.014), piano:part(0,.079,105),
      strings:part(49,.05,160,.06), harp:part(46,.03,200),
    },
    reverb:.19, crash:43, bar:ballad,
  },
};

// Beat-local helpers. Stop chord tones before the harmony changes. A held
// note keeps a little release when its pitch belongs to both chords.
function players(c) {
  const {beat, note, feel, vel, spb, chordAt} = c;
  const chord = n => chordAt(beat(n));
  const keys = (n,bottom,count) => chordVoicing(chord(n),bottom,count);
  const drum = (key,n,v,len=.24) => note('drums',key,vel(v),feel(beat(n),key===36?2:4),len);
  const strike = (name,key,n,len,v) => {
    const t = beat(n);
    let dur = len * spb;
    for (const next of c.chords) {
      if (next.startTime <= t+.002 || next.startTime >= t+dur || next.chord === chordAt(t)) continue;
      if (!chordVoicing(next.chord,key,1).includes(key)) dur = next.startTime - t;
      break;
    }
    note(name,key,vel(v),feel(t,3),dur);
  };
  const comp = (name,n,len,v,bottom=55,count=3) => {
    for (const key of keys(n,bottom,count)) strike(name,key,n,len,v);
  };
  const bass = (n,len,v,step=0) => {
    const root = bassRoot(chord(n));
    strike('bass',step === 7 ? fifthOf(root) : root + step,n,len,v);
  };
  const strum = (n,len,v,down=true) => {
    const shape = guitarVoicing(chord(n));
    c.strum('guitar',down ? shape : shape.slice(-3),feel(beat(n)),vel(v),len*spb,down);
  };
  return {keys,drum,strike,comp,bass,strum,chord};
}

function dance(c) {
  const { drum,bass,comp,strike,keys } = players(c);
  const alternate = c.b%2 === 1;
  for (let n=0; n<4; n++) {
    if (!c.fill || n!==3) drum(36,n,n === 0 ? 118 : 106,.35);
    if (n%2) {
      drum(38,n,84);
      drum(39,n+.015,100);
    }
    drum(42,n,60,.08);
    drum(46,n+.5,n===3 ? 80 : 65,.3);
    if (alternate || c.fill) drum(42,n+.75,47,.05);
    const guitar = keys(n,60,4);
    strike('guitar',guitar[(c.b+n)%3],n+.25,.16,68);
    strike('guitar',guitar[3],n+.75,.21,54);
  }
  if (c.fill) for (let j=0; j<4; j++) drum(38,3+j/4,60+13*j);
  for (const n of [0,.75,1.5,2,2.75,3.5]) {
    bass(n,n%1===0 ? .65 : .42,n%1===0 ? 105 : 90,n===2.75 && alternate ? 12 : 0);
  }
  for (const n of alternate ? [.5,1.5,2.25,2.75,3.5] : [.5,1.25,1.75,2.5,3.5]) {
    comp('keys',n,.29,n%1===.5?80:62,56,4);
  }
  c.sustain('pad',57,4,64);
}

// Hold the band back for the sung pickup. Every other bar answers with a
// pair of short, high chimes. Let the last beat breathe on the way out.
function bounce(c) {
  if (c.pickup) return;
  const {drum,bass,keys,comp,strike} = players(c);
  const answer = c.b%2===0;
  const kicks = answer ? [0,1.75,2.5] : [0,1.25,2.75];
  for (const n of kicks) {
    drum(36,n,n===0 ? 125 : 114,.48);
    drum(35,n,n===0 ? 123 : 115,.29);
  }
  drum(39,1.02,110,.28);
  drum(38,1.006,121,.25);
  drum(39,3.018,109,.27);
  drum(38,3.01,120,.24);
  drum(37,3.029,84,.18);
  for (let e=0;e<8;e++) {
    if (!e || e===6 || (answer && e===3)) continue;
    drum(42,e*.5+(e%2 ? .033 : 0),e%2 ? 46 : 58,.082);
  }
  if (c.fill) {
    for (let i=0;i<3;i++) drum(42,3.5+i/6,45+i*8,.072);
  } else if (!answer) drum(46,2.51,54,.18);
  bass(0,.29,113);
  if (answer) {
    bass(1.75,.22,101);
    bass(2.5,.3,112);
    comp('keys',1.23,.4,69,57,3);
    strike('chime',keys(2.75,73,3)[2],2.75,.21,91);
    strike('chime',keys(3.5,73,3)[1],3.5,.38,82);
  } else {
    bass(1.25,.28,96,7);
    bass(2.75,.255,111);
    comp('keys',.77,.65,76,52,4);
    comp('keys',2.5,.33,61,57,3);
  }
}

// The guitar keeps the pulse. The bass anticipates the next downbeat,
// leaving room for the vocal where the chords change in the last bar.
function nightTrain(c) {
  const {strike,drum,bass,strum,comp,chord} = players(c);
  const answer = !(c.b%2);
  const pick = (n,which,len,velocity) => {
    const shape = guitarVoicing(chord(n));
    strike('guitar',shape.at(which),n,len,velocity);
  };
  if (c.pickup) {
    strum(.026,.86,65);
    strum(1,1.5,69);
    drum(36,1.02,91,.34);
    pick(.76,-2,.7,69);
    pick(1,-1,.72,82);
    pick(1.54,-3,.58,68);
    drum(42,2.53,51,.1);
    drum(39,3.019,82,.21);
    comp('keys',2,1.85,66,56,4);
    pick(2.54,-2,.45,76);
    pick(3.29,-1,.39,67);
    pick(3.54,-2,.44,62);
    return;
  }
  for (const n of answer ? [0,2.03,2.76] : [0,1.535,2.55]) drum(36,n,n===0 ? 114 : 95,.41);
  for (const n of [1.022,3.023]) {
    drum(38,n,108,.23);
    drum(39,n+.021,94,.16);
  }
  for (let i=0;i<8;i++) {
    drum(42,i*.5+(i%2 ? .04 : 0),i%2 ? 62 : 45,.105);
  }
  if (c.fill) {
    drum(45,3.52,74,.17);
    drum(41,3.79,96,.3);
  } else if (answer) drum(46,3.5,50,.26);
  bass(0,1.4,104);
  bass(1.55,.36,82,7);
  bass(2,answer ? .69 : .46,91);
  if (answer) bass(2.77,.84,86,12);
  else bass(2.54,1.13,98,7);
  strike('bass',bassRoot(chord(4.001)),3.83,.14,72);
  comp('keys',0,1.18,79,53,4);
  comp('keys',1.55,.41,55,57,3);
  comp('keys',2.27,1.55,68,53,4);
  for (const n of [0,2]) comp('pad',n,2,64,61,3);
  strum(.012,.87,78);
  pick(.546,-2,.64,73);
  pick(1.27,-1,.74,78);
  pick(1.55,-3,.42,74);
  strum(2.017,.88,76);
  strum(2.54,.24,58,false);
  pick(3.04,-2,.56,65);
  pick(3.54,answer ? -3 : -1,.45,82);
}

// Firm, short chords answer the sustained lead. The cellos step
// beneath the repeated string figure, with a brass swell at the turn.
function orchestra(c) {
  const { bass,keys,comp,strike,drum } = players(c);
  const turn = c.fill && !c.pickup;
  const high = c.b%2===0;
  bass(0,1.36,96);
  bass(1.5,.42,77,7);
  bass(2,.93,90,12);
  bass(3,.91,80,7);
  for (const n of [0,2]) {
    comp('bows',n,turn ? 1.61 : .77,n===0 ? 107 : 83,high ? 61 : 56,3);
    const notes = keys(n,64,4);
    if (turn) {
      strike('bows',notes[3],n,.53,89);
      strike('bows',notes[2],n+.5,.33,72);
      strike('bows',notes[1],n+1,.45,76);
      strike('bows',notes[2],n+1.5,.33,78);
    } else {
      comp('bows',n+1,.38,91,high ? 57 : 61,4);
      if (n===2) comp('bows',n+1.5,.33,72,57,3);
    }
    comp('horns',n,turn ? 1.75 : .79,turn ? 86 : 70,48,3);
  }
  for (let i=0; i<8; i++) {
    const n = i/2;
    const notes = keys(n,54,4);
    strike('short',notes[high ? i%4 : 3-i%4],n,.47,i%2 ? 76 : 87);
    if (!(i%2)) comp('short',n,.38,73,62,2);
  }
  if (turn || c.pickup || high) {
    strike('timpani',keys(0,40,1)[0],0,.73,high ? 92 : 76);
    drum(36,0,79,.5);
  }
  if (turn) {
    for (let i=0; i<4; i++) {
      const n = 3+i/4;
      strike('timpani',keys(n,42,1)[0],n,.23,60+9*i);
    }
  }
}

function breakbeat(c) {
  const {drum,bass,comp,strike,keys} = players(c);
  const kicks = c.b%2 ? [0,.78,1.5,2.5,3.75] : [0,1.5,2.25,2.75];
  for (const n of kicks) {
    drum(36,n,n===0 ? 115 : 97,.4);
    bass(n,n===0 ? .73 : .44,95,n===2.75 ? 12 : 0);
  }
  for (const n of [1,3]) {
    drum(38,n+.015,100);
    drum(39,n+.034,86);
  }
  for (let e=0; e<8; e++) drum(42,e/2+(e%2 ? .045 : 0),e%2 ? 49 : 67,.08);
  if (c.fill) for (let i=1; i<6; i++) drum(42,3+i/6,44+5*i,.07);
  comp('keys',0,1.23,78,51,4);
  comp('keys',1.5,.32,64,56,3);
  comp('keys',2.75,1,70,54,4);
  for (const [n,index] of [[.5,1],[1.75,3],[2,2],[3.5,1]]) {
    strike('plucks',keys(n,65,4)[index],n,.41,75);
  }
}

function swing(c) {
  const {drum,bass,comp,strike,keys,chord} = players(c);
  for (let n=0; n<4; n++) {
    drum(51,n,n%2 ? 70 : 58,.35);
    if (n%2) {
      drum(44,n,72,.18);
      drum(51,n+2/3,48,.22);
    } else drum(36,n,71,.25);
    if (n===3 && chord(3)!==chord(4)) {
      strike('bass',bassRoot(chord(4))-1,3,.91,80);
    } else if (n===1) {
      strike('bass',keys(1,bassRoot(chord(1)),2)[1],1,.9,81);
    } else bass(n,.92,n ? 84 : 95,n===2 ? 7 : 0);
    comp('guitar',n+.018,.34,n%2 ? 77 : 62,53,3);
  }
  for (const n of c.b%2 ? [0,1+2/3,3] : [2/3,2,2+2/3]) comp('piano',n,.51,68,58,4);
  if (c.b%2 || c.fill) {
    comp('brass',2+2/3,.27,64,61,2);
    comp('brass',3,.54,75,58,3);
    drum(38,3+2/3,c.fill ? 65 : 48);
  }
}

function march(c) {
  const { drum,comp,bass,keys,strike } = players(c);
  const brisk = c.spb < .4;
  for (const n of [0,2]) {
    bass(n,.86,93,n && c.chordAt(c.beat(0))===c.chordAt(c.beat(2)) ? 7 : 0);
    drum(36,n,110,.43);
    drum(38,n,89);
    drum(38,n+.5,49);
    drum(38,n+.96,49,.08);
    drum(38,n+1,99);
    comp('brass',n,.81,n ? 80 : 93,49,4);
    comp('brass',n+1,.58,68,55);
    if (!brisk) drum(38,n+1.75,62);
  }
  c.sustain('horns',48,3,71);
  if (c.fill || c.b%2 === 1) {
    const steps = brisk ? 4 : 8;
    for (let j=0; j<steps; j++) {
      const n = 3+j/steps;
      drum(38,n,52+42*j/steps,.15);
    }
    for (let i=0; i<4; i++) {
      const n = 2+i/2;
      strike('winds',keys(n,76,4)[i],n,.4,68);
    }
  }
}

function sabbath(c) {
  const {bass,keys,strike,comp,drum} = players(c);
  for (const n of [0,2]) {
    const answer = c.b%2 && n===2;
    bass(n,answer ? .84 : 1.92,98);
    comp('horns',n,answer ? .8 : 1.89,answer ? 86 : 74,50,3);
    strike('timpani',keys(n,39,1)[0],n,1.1,n ? 83 : 99);
    drum(36,n,84,.53);
    if (answer) {
      for (let i=0;i<3;i++) {
        const at = n+1+i/3;
        bass(at,.27,72+i*12);
        comp('horns',at,.21,77+9*i,50);
      }
    }
    for (let i=0;i<4;i++) {
      const at = n+i/2;
      const shape = keys(at,58,4);
      strike('plucks',shape[i%2 ? 0 : 2],at,.26,i%2 ? 69 : 85);
      const upper = keys(at,70,3)[1];
      strike('violins',upper,at,.23,81);
      strike('violins',upper-(i%2 ? 1 : 0),at+.25,.22,66);
    }
  }
}

function organ(c) {
  const { keys,drum,bass,strike,comp } = players(c);
  for (const n of [0,2]) {
    bass(n,1.94,87);
    drum(36,n,n ? 87 : 100,.5);
    strike('timpani',keys(n,40,2)[0],n,1.7,96);
    comp('pipes',n,n ? 1.25 : 1.89,80,48,5);
  }
  if (c.b%2===0 || c.fill) strike('bells',keys(0,60,3)[0],0,3.7,79);
  for (let i=0; i<4; i++) {
    const n = 3+i/4;
    const j = c.b%2 ? i : 3-i;
    strike('pipes',keys(n,65,4)[j],n,.22,72);
    if (c.fill) strike('timpani',keys(n,38,2)[0],n,.35,51+i*15);
  }
  c.sustain('strings',58,4,72);
}

function chamber(c) {
  const { comp,keys,strike,bass,drum } = players(c);
  for (let n=0; n<c.barBeats; n++) {
    const accent = n===0 || c.barBeats===4 && n===2;
    bass(n,accent ? .9 : .65,accent ? 93 : 77,accent ? 0 : 7);
    if (accent) drum(36,n,76,.4);
    if (c.barBeats===3) {
      if (n) comp('bows',n,.69,n===1 ? 81 : 66,55,4);
      else strike('bows',keys(n,49,3)[0],n,.97,82);
    } else {
      comp('bows',n,accent ? .76 : .45,accent ? 85 : 66,54);
      if (!accent) comp('bows',n+.5,.34,58,57);
    }
    comp('plucks',n+.5,.4,n ? 69 : 77,54,3);
    for (let i=0; i<2; i++) {
      const at = n+i/2;
      const index = (n*2+i)%4;
      strike('keys',keys(at,63,4)[c.b%2 ? 3-index : index],at,.53,i ? 61 : 72);
    }
  }
}

function ranchera(c) {
  const {drum,bass,comp,strum,keys,strike} = players(c);
  const triple = c.barBeats===3;
  for (let n=0; n<c.barBeats; n++) {
    const strong = n===0 || (!triple && n===2);
    if (strong) {
      bass(n,.83,92,n || triple && c.b%2 ? 7 : 0);
      drum(36,n,89);
    } else {
      drum(37,n,68);
      strum(n,.49,n===1 ? 90 : 76);
    }
    strum(n+.5,.35,strong ? 74 : 54,false);
    drum(70,n+.5,strong ? 61 : 45);
    if (!strong) strike('strings',keys(n,61,3)[n%3],n,.83,77);
  }
  if (c.b%2===0 || c.fill) {
    comp('trumpet',c.barBeats-1.5,.38,65,60,2);
    comp('trumpet',c.barBeats-1,.71,83,63,2);
  }
  if (c.fill) drum(60,c.barBeats-.5,72);
}

function klezmer(c) {
  const {drum,bass,comp,keys,strike} = players(c);
  for (const n of [0,2]) {
    bass(n,.87,96);
    bass(n+1,.71,83,7);
    drum(36,n,94,.47);
    drum(38,n+1,83,.32);
    if (n || c.b%2) drum(38,n+1.75,49,.12);
    for (const up of [n+.5,n+1.5]) {
      comp('accordion',up,.425,up<1 ? 89 : 76,54,4);
      comp('plucks',up,.37,80,62);
    }
    const at = n+.94;
    const shape = keys(at,60,5);
    if (c.fill || n===2 && c.b%2) {
      strike('fiddle',shape[3]-1,at,.12,60);
      strike('fiddle',shape[3],at+.12,.41,88);
      strike('fiddle',shape[2],at+.56,.44,77);
    } else {
      strike('fiddle',shape[n ? 0 : 2],n,1.44,71);
    }
  }
}

function tango(c) {
  const {keys,drum,bass,comp,strike} = players(c);
  for (let n=0;n<4;n++) {
    const strong = n%2===0;
    bass(n,strong ? .72 : .36,strong ? 102 : 78,n===2 ? 7 : 0);
    comp('reeds',n+.075,strong ? .45 : .28,strong ? 92 : 74,51,4);
    comp('piano',n,strong ? .65 : .31,strong ? 88 : 77,48,4);
    if (strong) drum(36,n,78,.27);
    else drum(38,n,54,.15);
  }
  if (c.fill || c.b%2) {
    const target = keys(4,76,1)[0];
    for (let i=0;i<6;i++) strike('piano',target+6-i,3.4+i*.1,.15,55+i*5);
    strike('violins',keys(3,61,2)[1],3,.82,86);
  } else {
    const notes = keys(0,61,4);
    strike('violins',notes[1],0,1.66,73);
    strike('violins',notes[2],2,.89,82);
    strike('violins',notes[1],3,.75,68);
  }
}

function habanera(c) {
  const {drum,bass,comp,strum} = players(c);
  // The dotted opening and two eighths of each two-beat bass pattern
  // are answered by short plucked chords.
  for (const n of [0,2]) {
    for (const [at,len,step,v] of [[0,.68,0,98],[.75,.21,7,70],[1,.41,12,84],[1.5,.4,7,72]]) {
      bass(n+at,len,v,step);
      comp('strings',n+at,len,v-9,53,3);
    }
    strum(n+1,.5,69);
    strum(n+1.5,.36,55,false);
    drum(64,n,73);
    drum(62,n+.75,66);
    drum(75,n+1.5,54);
    comp('reeds',n,c.fill ? .88 : 1.38,n ? 70 : 76,58);
    if (c.fill) comp('reeds',n+1.5,.35,64,55);
  }
}

function island(c) {
  const {drum,bass,strum,keys,strike} = players(c);
  for (const n of [0,2]) {
    drum(36,n,91);
    drum(37,n+1,75);
    drum(63,n+.75,49);
    drum(64,n+1.5,70);
    bass(n,1.35,90,n ? 7 : 0);
    bass(n+1.5,.38,69,n ? 12 : 7);
  }
  for (let i=0; i<8; i++) {
    const n = i/2;
    drum(70,n,i%2 ? 65 : 55);
    if (i%2) strum(n,.32,80);
    else if (i%4===2) strum(n+.24,.16,61,false);
    if ([0,3,6,7].includes(i)) strike('mallets',keys(n,63,4)[(i+c.b)%4],n,.55,i===0 ? 76 : 64);
  }
  c.sustain('pad',54,4,70);
}

function lullaby(c) {
  const {drum,bass,strike,keys} = players(c);
  const pulse = c.barBeats/2;
  for (const n of [0,pulse]) {
    bass(n,pulse-.04,n ? 61 : 76,n ? 7 : 0);
    drum(81,n,45,.68);
    const top = keys(n,71,4);
    strike('box',top[(n ? 1 : 0) + c.b%3],n,pulse*.88,n ? 50 : 67);
    if (c.fill) strike('box',top[3],n+pulse/2,pulse*.42,54);
  }
  const arp = [0,2,3,4,3,2,1,2];
  for (let i=0; i<c.barBeats*2; i++) {
    const n = i/2;
    strike('harp',keys(n,52,5)[arp[i]],n,1.28,i%3 ? 58 : 76);
  }
  c.sustain('strings',51,4,65);
}

function ballad(c) {
  const {drum,bass,strike,comp,keys} = players(c);
  const steps = c.barBeats===3 ? [0,2,3,4,3,2] : [0,2,3,1,0,4,3,2];
  for (const [i,index] of steps.entries()) {
    const n = i/2;
    strike('piano',keys(n,50,5)[index],n,1.1,i%2 ? 60 : 73);
    if (i>0 && i%2===0) {
      comp('piano',n,.74,55,64,2);
      drum(42,n,45,.14);
    }
  }
  bass(0,c.barBeats-.62,84);
  bass(c.barBeats-.5,.39,68,7);
  drum(36,0,72,.4);
  drum(37,c.barBeats===3 ? 2 : 1,53);
  if (c.barBeats===4) drum(37,3,62);
  if (c.fill || c.b%2) {
    for (let i=0; i<4; i++) {
      const n = c.barBeats-1+i/4;
      strike('harp',keys(n,64,4)[i],n,.58,55+5*i);
    }
  }
  c.sustain('strings',54,4,67);
}

for (const name of ['chamber','ranchera','lullaby','ballad']) {
  ARRANGEMENTS[name+'3'] = {...ARRANGEMENTS[name],beats:3};
}
