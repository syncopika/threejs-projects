# mapping MIDI to movement idea  
    
In this demo I explore reading in a MIDI file (thanks to @tonejs/midi) and trying to map 3d mesh movements via shape keys to the notes.    
In particular, I'm extracting the individual drum parts (snare and kick drums with this demo) from the drum track of the MIDI and mapping them to their respective 3d models :).    
    
For the drum models, I'm taking advantage of shape keys to indicate when they're hit.    
    
Future idea: I think this work could aid well in implementing a rhythm game given a particular MIDI file?    
    
![gif of the demo featuring a kick and snare drum](20-12-2026_192730.gif)    