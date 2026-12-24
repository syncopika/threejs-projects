// MIDI-to-mesh-movement mapping idea using tonejs/midi
// https://github.com/Tonejs/Midi/

const container = document.getElementById('container');

const fov = 60;
const camera = new THREE.PerspectiveCamera(fov, container.clientWidth / container.clientHeight, 0.01, 1000);
camera.position.set(0, 8, 10);
camera.rotateX(-Math.PI / 8);

// optional stuff
//const keyboard = new THREEx.KeyboardState();
//const raycaster = new THREE.Raycaster();
//const mouse = new THREE.Vector2();
//const clock = new THREE.Clock();

const loadingManager = new THREE.LoadingManager();
setupLoadingManager(loadingManager);

const loader = new THREE.GLTFLoader(loadingManager);

const renderer = new THREE.WebGLRenderer({antialias: true});
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.setSize(container.clientWidth, container.clientHeight);    
container.appendChild(renderer.domElement);

// set up trackball control
const controls = new THREE.TrackballControls(camera, renderer.domElement);
controls.rotateSpeed = 3.2;
controls.zoomSpeed = 1.2;
controls.panSpeed = 0.8;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xeeeeee);
scene.add(camera);

const spotLight = new THREE.SpotLight(0xffffff);
spotLight.position.set(0, 25, 20);
spotLight.castShadow = true;
scene.add(spotLight);

const hemiLight = new THREE.HemisphereLight(0x111111);
hemiLight.position.set(0, 0, 0);
scene.add(hemiLight);

// add a plane
const planeGeometry = new THREE.PlaneGeometry(25, 25);
const planeMaterial = new THREE.MeshLambertMaterial({color: 0x055C9D});
const plane = new THREE.Mesh(planeGeometry, planeMaterial);
plane.rotateX(-Math.PI / 2);
plane.receiveShadow = true;
plane.castShadow = true;
scene.add(plane);

// add another plane to represent the target area where keypresses can get registered as note hits
// for our rhythm game idea
const planeGeometry2 = new THREE.PlaneGeometry(25, 0.8);
const planeMaterial2 = new THREE.MeshLambertMaterial({color: 0x000C9D});
const plane2 = new THREE.Mesh(planeGeometry2, planeMaterial2);
plane2.translateY(0.08);
plane2.translateZ(4.5);
plane2.rotateX(-Math.PI / 2);
//plane2.material.wireframe = true;
scene.add(plane2);

// sphere representing bass drum
const sphereGeometry = new THREE.SphereGeometry(0.9, 32, 16);
const sphereMaterial = new THREE.MeshPhongMaterial({color: '#cccccc'});
const sphere = new THREE.Mesh(sphereGeometry, sphereMaterial);
sphere.receiveShadow = true;
sphere.castShadow = true;
sphere.position.x = -1.3;
sphere.position.y = 4;
sphere.position.z = -5;
scene.add(sphere);

// sphere representing snare drum
const sphereGeometry2 = new THREE.SphereGeometry(0.4, 32, 16);
const sphereMaterial2 = new THREE.MeshPhongMaterial({color: '#00f101'});
const sphere2 = new THREE.Mesh(sphereGeometry2, sphereMaterial2);
sphere2.receiveShadow = true;
sphere2.castShadow = true;
sphere2.position.x = 1.3;
sphere2.position.y = 4;
sphere2.position.z = -5.8;
scene.add(sphere2);

let isPlaying = false;
let startTime = null;

let audioSource;
let audioFileUrl;

let bassDrumMesh = null;
let snareDrumMesh = null;

const midi = await Midi.fromUrl('../models/080415pianobgm3popver.mid');
console.log(midi);

// need to take into account tempo!
// tonejs MIDI uses ticks, which is tempo-agnostic of course and only gives us relative spacing/duration of notes
const bpm = midi.header.tempos[0].bpm; // beats per minute - should be 108 for this demo
const ppq = midi.header.ppq; // length of a quarter note

// we're only interested in the drums for this demo :)
// for the specific drumkit i'm using in the MIDI file, it's the "acoust kits 1_2.sf2" soundfont
const drums = midi.tracks.find(inst => inst.name === 'drum');

// let's get the bass drum notes. they'll be with a midi value of 36.
// helpful! https://computermusicresource.com/midikeys.html
const bassDrumNotes = drums.notes.filter(n => n.midi === 36);

// and also the snare drum notes. snare dum notes have a midi value of 40.
const snareDrumNotes = drums.notes.filter(n => n.midi === 40);

const bassDrum = getNoteDurations(bassDrumNotes);
//console.log(bassDrum);

const snareDrum = getNoteDurations(snareDrumNotes);

const zOffsetBassDrum = 2.5;
const zOffsetSnareDrum = 2.5;

let bassDrumNotes3d = [];
let snareDrumNotes3d = [];

// set up web audio stuff
const audioCtx = new (window.AudioContext || window.webkitAudioContext)();

const bufferSourceGainNode = audioCtx.createGain();
bufferSourceGainNode.connect(audioCtx.destination); // this gain node controls the music

// this is the main gain node that all the gain nodes of the drum notes will feed into.
// having one single gain node here (whose value should only ever be 0 or 1) will allow us to toggle
// the drum sounds on/off. we can't use the gain nodes of each of notes 
// of the drum sounds because they're scheduled via setValueAtTime.
const drumGainNode = audioCtx.createGain();
drumGainNode.connect(audioCtx.destination);

function loadAudioFile(url){
  audioSource = audioCtx.createBufferSource();
  const req = new XMLHttpRequest();
  req.open('GET', url, true);
  req.responseType = 'arraybuffer';
  req.onload = function(){
    audioCtx.decodeAudioData(req.response, (buffer) => {
      if (!audioSource.buffer) audioSource.buffer = buffer;
      audioSource.connect(bufferSourceGainNode);
    });
  };
  req.send();
}

function getModel(modelFilePath){
  return new Promise((resolve) => {
    loader.load(
      modelFilePath,
      function(gltf){
        resolve(gltf.scene);
      },
      // called while loading is progressing
      function(xhr){
        console.log((xhr.loaded / xhr.total * 100) + '% loaded');
      },
      // called when loading has errors
      function(error){
        console.log('An error happened');
        console.log(error);
      }
    );
  });
}

// generate the notes that users should try to "hit" on time
// instrumentNotes should come from getNoteDurations()
// offsetZ should be how far the notes should be from the target area (the area where note hits get registered)
function generateNotes3d(instrumentNotes, startPosX, color = '#aaaaaa', offsetZ = 0){
  const convertStartTimeToPosition = (ticks) => {
    // TODO: not sure what to actually do here yet lol. just playing with numbers for now
    // I think we want to decide how much distance 1 tick (from the MIDI data) should represent?
    // pretty sure all notes should be going at the same speed so translating them all by the same value in
    // the update loop should be fine maybe?
    return ticks / 128 / 2; // this value seems to work well enough but not fully sure why yet
  }
  
  return instrumentNotes.map(note => {
    // create a 3d sphere for the note
    const sphereGeometry = new THREE.SphereGeometry(0.18, 32, 16);
    const sphereMaterial = new THREE.MeshPhongMaterial({color});
    const sphere = new THREE.Mesh(sphereGeometry, sphereMaterial);
    sphere.receiveShadow = true;
    sphere.castShadow = true;
    sphere.position.x = startPosX;
    sphere.position.y = 0.025;
    sphere.position.z = offsetZ - convertStartTimeToPosition(note.ticks);
    
    // make sphere initially invisible
    sphere.visible = false;
    
    scene.add(sphere);
    
    return {
      mesh: sphere,
      hit: false, // used to indicate whether this note was evaluated yet for the rhythm game idea
      ...note,
    };
  });
  
  return notes3d;
}

// for rhythm game idea
function toggle3dNoteVisibility(note3d, zThreshold = 1){
  if(!note3d.visible && note3d.position.z >= zThreshold){
    note3d.visible = true;
  }
}

// for rhythm game idea
// notes should be the output of generateNotes3d()
function markOrRemoveOldestNote(notes){
  if(notes.length > 0){
    const targetAreaMidpoint = plane2.position.z;
    const oldestNoteZPos = notes[0].mesh.position.z;
    
    /*
    if(oldestNoteZPos >= targetAreaMidpoint){
      notes[0].mesh.material.color = new THREE.Color('#111111');
    }*/
    
    if(oldestNoteZPos > targetAreaMidpoint + 0.5){
      notes[0].mesh.visible = false;
      notes.shift(); 
    }
  }
}

// for rhythm game idea
function removeNotes(notes){
  notes.forEach(note => scene.remove(note.mesh));
}

// for rhythm game idea
function evaluateNoteHitAccuracy(note){
  // based on when a user registers a note hit based on keypress,
  // we want to see if that keypress coincided with the note being in the right
  // z position
  
  // we consider the target area plane's center to be where a perfect note hit should be
  const targetAreaMidpoint = plane2.position.z;
  
  const delta = targetAreaMidpoint - note.position.z;
  
  // if delta is too positive, it's past the midpoint and shouldn't be considered at all for evaluation
  //if(delta > 0.05) return;
  
  // let's change the color of the note to a color representing how accurate the hit was
  if(delta >= 0 && delta <= 0.2){
    note.material.color = new THREE.Color('#8cf019'); // neon green
  }else if(delta > 0.2 && delta <= 0.3){
    note.material.color = new THREE.Color('#e6f019'); // yellow 
  }else if(delta > 0.3){
    // the note hit was way too early
    note.material.color = new THREE.Color('#ff3919'); // red
  }
}

// given some value of ticks for a note,
// get the duration of the note in milliseconds
// ticks == length of a note
// ppq == length for a single quarter note (e.g. 1 beat)
// bpm == beats per minute
function calculateDurationForTicks(ppq, bpm, ticks){
  const msPerMin = 60000;
  const durationPerBeat = msPerMin / bpm;
  return ticks / ppq * durationPerBeat;
}

// precalculate how long each note of an instrument needs to be in milliseconds
function getNoteDurations(notes){
  return notes.map(n => {
    const start = calculateDurationForTicks(ppq, bpm, n.ticks);
    const duration = calculateDurationForTicks(ppq, bpm, n.durationTicks);
    return {
      // we care about the midi note (so we know which drum to affect), 
      // duration in ms, 
      // when it should start relative to whenever the instrument should start playing
      // and when it should end relative to whenever the instrument should start playing
      midi: n.midi,
      start,
      duration,
      end: start + duration,
      // and also when it should start in terms of ticks/ppq - useful for the rhythm game idea and better than using start (which is in milliseconds/float)
      ticks: n.ticks,
    };
  });
}

function setMorphAction(instrument, actionName, amount){
  const targetInfluenceIndex = instrument.morphTargetDictionary[actionName];
  if(targetInfluenceIndex !== undefined){
    instrument.morphTargetInfluences[targetInfluenceIndex] = amount;
  }
}

function getDrumMorphAmount(elapsedTime, noteStart, offset){
  const morphStartTime = noteStart - offset; // when to actually start the shape key morph for kick drum
  const morphEndTime = noteStart + offset; // when we want the shape key morph to actually end
  
  if(elapsedTime < morphStartTime || elapsedTime > morphEndTime){
    return 0;
  }
  
  if(elapsedTime <= noteStart){
    // morph towards 1.0 (going towards kicked state)
    const alpha = (elapsedTime - morphStartTime) / offset;
    return THREE.MathUtils.clamp(alpha, 0, 1);
  }else{
    // morph towards 0.0 (going back to rest state)
    const alpha = (elapsedTime - morphEndTime) / offset;
    return 1 - THREE.MathUtils.clamp(alpha, 0, 1);
  }
}

function update(){
  if(isPlaying && bassDrum && snareDrum){    
    const elapsedTime = (audioCtx.currentTime - startTime) * 1000; // in milliseconds
    
    // rhythm game stuff
    for(let note of bassDrumNotes3d){
      // make visible if in range
      toggle3dNoteVisibility(note.mesh);
      note.mesh.translateZ(0.015); // TODO: this value seems to work well enough but not sure why yet. definitely need to dynamically derive it, probably based on bpm?
      markOrRemoveOldestNote(bassDrumNotes3d);
    }
    
    for(let note of snareDrumNotes3d){
      toggle3dNoteVisibility(note.mesh);
      note.mesh.translateZ(0.015); // TODO: this value seems to work well enough but not sure why yet. definitely need to dynamically derive it, probably based on bpm?
      markOrRemoveOldestNote(snareDrumNotes3d);
    }
    
    // animation stuff
    // handle kick drum
    const kickDrumTimeOffset = 100; // milliseconds offset
    
    let kickMorphAmount = 0;
    
    // I admit I had to ask Gemini in Google Search for some help/direction with getting lerping right for the shape keys.
    // It pointed out I wasn't handling overlapping notes properly and offered the strategy below of looping through all the notes
    // to resolve the final morph influence of the note that should be playing right now, which is way better than my initial strategy
    // of trying to move to the next note incrementally depending on elapsed time and note start time.
    for(let i = 0; i < bassDrum.length; i++){
      // we're looping through all the bass drum notes to handle any notes that might overlap
      const note = bassDrum[i];
      const isInPast = elapsedTime > (note.start + kickDrumTimeOffset);
      const isInFuture = (note.start - elapsedTime) > kickDrumTimeOffset; // any note that starts more than the offset
      if(isInPast){
        // skip notes already played
        continue;
      }
      
      if(isInFuture){
        // we don't need to look at any notes at all that are way in the future. 
        // by now we should have the right morph amount 
        break;
      }
      
      const morphAmount = getDrumMorphAmount(elapsedTime, note.start, kickDrumTimeOffset);
      kickMorphAmount = Math.max(kickMorphAmount, morphAmount);
    }
    
    sphere.position.y = THREE.MathUtils.lerp(4, 8, kickMorphAmount);

    if(bassDrumMesh){
      setMorphAction(bassDrumMesh, 'pedal', kickMorphAmount);
    }
    
    // handle snare drum
    const snareDrumTimeOffset = 50;
    
    let snareMorphAmount = 0;
    
    for(let i = 0; i < snareDrum.length; i++){
      const note = snareDrum[i];
      const isInPast = elapsedTime > (note.start + snareDrumTimeOffset);
      const isInFuture = (note.start - elapsedTime) > snareDrumTimeOffset;
      if(isInPast){
        continue;
      }
      
      if(isInFuture){
        break;
      }
      
      const morphAmount = getDrumMorphAmount(elapsedTime, note.start, snareDrumTimeOffset);
      snareMorphAmount = Math.max(snareMorphAmount, morphAmount);
    }
    
    sphere2.position.y = THREE.MathUtils.lerp(4, 8, snareMorphAmount);

    if(snareDrumMesh){
      setMorphAction(snareDrumMesh, 'hit', snareMorphAmount);
    }
  }
}

// for rhythm game idea
// Every registered keypress should evaluate the oldest note but then mark that note
// as one that can't be evaluated again so every note can only be looked at once and that way
// we can take into account notes that come in fast succession properly.
function keydown(evt){
  if(evt.keyCode === 65){
    // a
    // this is for hitting bass drum notes
    if(bassDrumNotes3d.length > 0){
      const latestBassDrumNote = bassDrumNotes3d.find(n => n.hit === false); // note that the hit property
      if(latestBassDrumNote){
        evaluateNoteHitAccuracy(latestBassDrumNote.mesh);
        latestBassDrumNote.hit = true;
      }
    }
  }else if(evt.keyCode === 68){
    // d
    // this is for hitting snare drum notes
    if(snareDrumNotes3d.length > 0){
      const latestSnareDrumNote = snareDrumNotes3d.find(n => n.hit === false);
      if(latestSnareDrumNote){
        evaluateNoteHitAccuracy(latestSnareDrumNote.mesh);
        latestSnareDrumNote.hit = true;
      }
    }
  }
}
document.addEventListener('keydown', keydown);

// Google Gemini helped with this one when trying to figure out why the animations are getting out of alignment with the original audio
// (it turns out the real issue was I'm dumb and the audio file I had assumed to match the MIDI file that I generated more recently did not actually match,
// probably since the audio file itself is fairly old now and maybe there was something different about compared to the source file I used to generate the MIDI -__-)
// but this is a cool feature also!
let debugNotes = [];
function scheduleDebugNote(startTime, noteStartMs, freq) {
  const playTime = startTime + (noteStartMs / 1000);

  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();

  osc.type = 'sine';
  osc.frequency.setValueAtTime(freq, playTime);
  
  // drop the pitch quickly for a punchy blip/thump
  osc.frequency.exponentialRampToValueAtTime(50, playTime + 0.06);

  // have gain fadeout to prevent clicks in the sound
  gain.gain.setValueAtTime(0.3, playTime);
  gain.gain.exponentialRampToValueAtTime(0.001, playTime + 0.08);

  osc.connect(gain);
  gain.connect(drumGainNode);

  osc.start(playTime);
  osc.stop(playTime + 0.08);
  
  return {osc, gain};
}

document.getElementById('start').addEventListener('click', async () => {
  if(!isPlaying){
    if(audioCtx.state === 'suspended'){
      await audioCtx.resume();
    }
    
    // for rhythm game idea
    if(document.getElementById('toggleRhythmGameIdea').checked){
      bassDrumNotes3d = generateNotes3d(bassDrum, -5, '#cccccc', zOffsetBassDrum);
      snareDrumNotes3d = generateNotes3d(snareDrum, 5, '#cccccc', zOffsetSnareDrum);
      
      startTime = audioCtx.currentTime + 2; // add 2 sec delay to give user time to prepare for the rhythm game! :D
    }else{
      startTime = audioCtx.currentTime + 0.05; // schedule playback slightly in the future to maximize sync with animation
    }
    
    bassDrum.forEach(n => debugNotes.push(scheduleDebugNote(startTime, n.start, 120))); // low thump for kick
    snareDrum.forEach(n => debugNotes.push(scheduleDebugNote(startTime, n.start, 440))); // higher-pitched blip for snare

    if(audioSource){
      audioSource.start(startTime);
    }
    
    isPlaying = true;
  }
});

document.getElementById('stop').addEventListener('click', () => {
  // reset stuff
  sphere.position.y = 4;
  sphere2.position.y = 4;
  
  if(bassDrumMesh){
    setMorphAction(bassDrumMesh, 'pedal', 0);
  }
  
  if(snareDrumMesh){
    setMorphAction(snareDrumMesh, 'hit', 0);
  }
  
  if(isPlaying && audioSource){
    audioSource.stop();
    // reload since we can't restart buffer source
    loadAudioFile(audioFileUrl);
  }
  
  isPlaying = false;
  
  debugNotes.forEach(nodes => {
    const {osc, gain} = nodes;
    osc.stop();
    gain.disconnect();
  });
  
  debugNotes = [];
  
  removeNotes(bassDrumNotes3d);
  removeNotes(snareDrumNotes3d);
  
  bassDrumNotes3d = [];
  snareDrumNotes3d = [];
});

document.getElementById('toggleMusic').addEventListener('change', (evt) => {
  const enabled = evt.target.checked;
  
  if(enabled){
    bufferSourceGainNode.gain.value = 1;
  }else{
    bufferSourceGainNode.gain.value = 0;
  }
});

document.getElementById('toggleDrumSounds').addEventListener('change', (evt) => {
  const enabled = evt.target.checked;
  
  if(enabled){
    drumGainNode.gain.value = 1;
  }else{
    drumGainNode.gain.value = 0;
  }
});

// load demo audio
audioFileUrl = '../models/080415pianobgm3popver.ogg'; //'../models/drumtest.ogg'; // don't use '../models/080415pianobgm3popver-edit-steinway.ogg' - it's actually slightly different lol
loadAudioFile(audioFileUrl);

// get models
getModel('../models/kickdrum.gltf').then(kickdrum => {
  kickdrum.rotateY(Math.PI / 1.8);
  kickdrum.translateY(0.1);
  kickdrum.translateZ(-2);
  scene.add(kickdrum);
  bassDrumMesh = kickdrum.children[0];
  bassDrumMesh.castShadow = true;
});

getModel('../models/snaredrum.gltf').then(snaredrum => {
  snaredrum.rotateY(Math.PI / 4);
  snaredrum.translateZ(1.1);
  snaredrum.translateX(0.9);
  snaredrum.children.forEach(c => c.castShadow = true);
  scene.add(snaredrum);
  snareDrumMesh = snaredrum.children[1];
});

function animate(){
  controls.update(); // update trackball control
  update();
  renderer.render(scene, camera);
  requestAnimationFrame(animate);
}

animate();