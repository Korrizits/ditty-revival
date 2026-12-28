// Shared by Home and the offline build of its example video.
export const example = {
  id:'featured', songId:'textmeback', title:'Text Me Back', voice:'pop',
  text:'You text. It sings! Put your paws up in the air!',
  caption:'You text. It sings! #ditty #cat #music',
};

// Each gallery entry uses a different performance preset.
// Select from these fixed examples instead of putting private text in a URL.
export const gallery = [
  {songId:'textmeback', voice:'pop', text:'My cat just stole my PIZZA!', loop:'auto'},
  {songId:'hallofmountainking', voice:'spooky', text:'Do not wake up the sleeping monster!'},
  {songId:'latenightglow', voice:'soul', text:'Please pick up the phone. I am at the door.', loop:'phone'},
  {songId:'jinglebells', voice:'indie', text:'Let it snow! I am going back to bed.'},
  {songId:'cielitolindo', voice:'spanish', text:'Te quiero mucho, mi corazón.', loop:'hearts'},
  {songId:'danceofthesugarplum', voice:'bright', text:'Who left the cookies on the moon?', loop:'planet'},
];

export function localExample(index, songs, voices=[]) {
  const item = gallery[index];
  const song = item && songs.find(s=>s.id===item.songId);
  if (!song) return null;
  const voice = voices.find(v=>v.id===item.voice) ?? voices.find(v=>v.id===song.voice);
  return {song,text:item.text,loop:item.loop,voice:voice?.id || 'auto',style:'auto'};
}
