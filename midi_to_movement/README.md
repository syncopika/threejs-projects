# mapping MIDI to movement idea  
    
In this demo I explore reading in a MIDI file (thanks to @tonejs/midi) that I exported from LMMS and trying to map 3d mesh movements via shape keys to the notes.  

In particular, I'm extracting the individual drum parts (snare and kick drums with this demo) from the drum track of the MIDI and mapping them to their respective 3d models :).    
    
For the drum models, I'm taking advantage of shape keys to animate when they're hit.  

I think what's especially useful and interesting here is that a drum part written out in a DAW like LMMS means the different parts of the drum, like the kick and the snare, are different notes.  

For my demo piece, the kick drum has a MIDI value of 36 and the snare has a MIDI value of 40. Therefore we can separate those notes out and do what we want with them independently, such as mapping them to separate 3D animations! Additionally, we also get important data like note duration and when it should play.  

Similarly, any instrument can be analyzed in this way from the MIDI file.  

![gif of the demo featuring a kick and snare drum](20-12-2026_192730.gif)  

Additionally, I implemented a super rudimentary rhythm game idea but hopefully it further demonstrates how we can leverage MIDI data! :D

rhythm game mode:
![gif of the demo's rhythm game mode](24-12-2026_131708.gif)