# mapping MIDI to movement idea  
    
In this demo I explore reading in a MIDI file (thanks to @tonejs/midi) and trying to map 3d mesh movements via shape keys to the notes.    
In particular, I'm extracting the individual drum parts (snare and kick drums with this demo) from the drum track of the MIDI and mapping them to their respective 3d models :).    
    
One glaring issue right now though is syncing the audio well with the animations. I believe the MIDI-to-animation mappings are working fine (thanks also to Gemini's help for sorting out some algorithmic issues I had) but it seems to get out of alignment with the audio after a few seconds.    
    
Future work: I think this work could aid well in implementing a rhythm game given a particular MIDI file? I'd also like to explore just playing the MIDI notes individually as they're seen in the update loop via audio nodes, instead of playing the full audio separately and trying to sync things.
    
![gif of the demo featuring a kick and snare drum](20-12-2026_192730.gif)    