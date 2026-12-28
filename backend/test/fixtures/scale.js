import { writeMidi } from 'midi-file';

const end = { deltaTime:0, type:'endOfTrack', meta:true };
const track = (channel,name,notes) => [
  { deltaTime:0,type:'trackName',meta:true,text:name },
  { deltaTime:0,type:'programChange',channel,programNumber:0 },
  ...notes.flatMap(noteNumber=>[
    {deltaTime:0,type:'noteOn',channel,noteNumber,velocity:90},
    {deltaTime:480,type:'noteOff',channel,noteNumber,velocity:0},
  ]), end,
];
export const midi = Buffer.from(writeMidi({
  header:{format:1,ticksPerBeat:480,numTracks:3},
  tracks:[
    [{deltaTime:0,type:'setTempo',microsecondsPerBeat:500000,meta:true},
      {deltaTime:960,type:'setTempo',microsecondsPerBeat:600000,meta:true},end],
    track(1,'Piano',[48,50,52,53,55,57,59,60]),
    track(0,'Vocal',[60,62,64,65,67,69,71,72]),
  ],
}));
