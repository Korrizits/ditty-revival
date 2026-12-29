// Shared by Home and the offline build of its example video.
export const example = {
  id:'featured', songId:'readreceipt', title:'Left on Read', voice:'pop',
  text:'You left me on read so I taught my cat to sing about you',
  caption:'My cat has something to say. #ditty #cat',
};

// Each gallery entry uses a different performance preset.
// Select from these fixed examples instead of putting private text in a URL.
export const gallery = [
  {songId:'textmeback', voice:'pop', text:'My cat just stole my PIZZA!', loop:'auto'},
  {songId:'hallofmountainking', voice:'spooky', text:'Do not wake up the sleeping monster!'},
  {songId:'latenightglow', voice:'soul', text:'Please pick up the phone. I am at the door.', loop:'phone'},
  {songId:'jinglebells', voice:'indie', text:'Let it snow! I am going back to bed.'},
  {songId:'cielitolindo', voice:'spanish', text:'Te quiero mucho, mi corazón.', loop:'hearts'},
  {songId:'danceofthesugarplum', voice:'falsetto', text:'Who left the cookies on the moon?', loop:'planet'},
  {songId:'lasttrainhome', voice:'tenor', text:"I missed the last train home, so I'll stay here with you.", loop:'hearts'},
  {songId:'echoroom', voice:'bright', text:'You said the room was empty but the moment I said hello I heard my voice come back from the other end of the hall'},
  {songId:'curtaincall', voice:'opera', text:'I came here to sing. Bring me the microphone!', loop:'auto'},
];

export function localExample(index, songs, voices=[]) {
  const item = gallery[index];
  const song = item && songs.find(s=>s.id===item.songId);
  if (!song) return null;
  const voice = voices.find(v=>v.id===item.voice) ?? voices.find(v=>v.id===song.voice);
  return {song,text:item.text,loop:item.loop,voice:voice?.id || 'auto',style:'auto'};
}
