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
const clock = new THREE.Clock();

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
spotLight.position.set(0, 26, 15);
spotLight.castShadow = true;
spotLight.shadow.mapSize.width = 1024;
spotLight.shadow.mapSize.height = 1024;
scene.add(spotLight);

const hemiLight = new THREE.HemisphereLight(0x111111);
hemiLight.position.set(0, 0, 0);
scene.add(hemiLight);

// add a plane and a sphere
const planeGeometry = new THREE.PlaneGeometry(25, 25);
const planeMaterial = new THREE.MeshLambertMaterial({color: 0x055C9D});
const plane = new THREE.Mesh(planeGeometry, planeMaterial);
plane.rotateX(-Math.PI / 2);
plane.receiveShadow = true;
plane.castShadow = true;
scene.add(plane);

// bass drum
const sphereGeometry = new THREE.SphereGeometry(0.9, 32, 16);
const sphereMaterial = new THREE.MeshPhongMaterial({color: '#cccccc'});
const sphere = new THREE.Mesh(sphereGeometry, sphereMaterial);
sphere.receiveShadow = true;
sphere.castShadow = true;
sphere.position.x = -1;
sphere.position.y = 4;
sphere.position.z = -5;
scene.add(sphere);

// snare drum
const sphereGeometry2 = new THREE.SphereGeometry(0.4, 32, 16);
const sphereMaterial2 = new THREE.MeshPhongMaterial({color: '#00f101'});
const sphere2 = new THREE.Mesh(sphereGeometry2, sphereMaterial2);
sphere2.receiveShadow = true;
sphere2.castShadow = true;
sphere2.position.x = 1;
sphere2.position.y = 4;
sphere2.position.z = -5.8;
scene.add(sphere2);

let isPlaying = false;

const midi = await Midi.fromUrl('../models/080415pianobgm3popver.mid');
console.log(midi);

// need to take into account tempo!
// tonejs MIDI uses ticks, which is tempo-agnostic of course and only gives us relative spacing/duration of notes
const bpm = 108; // beats per minute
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
const snareDrum = getNoteDurations(snareDrumNotes);

let startTime = null;

// set up web audio stuff
// TODO: evaluate any audio latency? the audio seems to get out of alignment with the animations after a few seconds :/
const audioCtx = new (window.AudioContext || window.webkitAudioContext)();

let audioSource;
let audioFileUrl;

let bassDrumMesh = null;
let snareDrumMesh = null;

// load demo audio
audioFileUrl = '../models/080415pianobgm3popver-edit-steinway.ogg';
loadAudioFile(audioFileUrl);

function loadAudioFile(url){
  audioSource = audioCtx.createBufferSource();
  const req = new XMLHttpRequest();
  req.open('GET', url, true);
  req.responseType = 'arraybuffer';
  req.onload = function(){
    audioCtx.decodeAudioData(req.response, (buffer) => {
      if (!audioSource.buffer) audioSource.buffer = buffer;
      audioSource.connect(audioCtx.destination);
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
      // and when it should end relative tp whenever the instrument should start playing
      midi: n.midi,
      start,
      duration,
      end: start + duration,
    }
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
      const isInPast = elapsedTime - (startTime + note.start) > 0;
      const isInFuture = (startTime + note.start) - elapsedTime > 300; // any note that starts more than 300 ms from now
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
    };
    
    sphere.position.y = THREE.MathUtils.lerp(4, 8, kickMorphAmount);

    if(bassDrumMesh){
      setMorphAction(bassDrumMesh, 'pedal', kickMorphAmount);
    }
    
    // handle snare drum
    const snareDrumTimeOffset = 50;
    
    let snareMorphAmount = 0;
    
    for(let i = 0; i < snareDrum.length; i++){
      const note = snareDrum[i];
      const isInPast = elapsedTime - (startTime + note.start) > 0;
      const isInFuture = (startTime + note.start) - elapsedTime > 300;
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

function keydown(evt){
  if(evt.keyCode === 32){
    // spacebar
  }else if(evt.keyCode === 49){
    //1 key
  }else if(evt.keyCode === 50){
    //2 key
  }else if(evt.keyCode === 82){
    // r key
  }
}
document.addEventListener('keydown', keydown);

document.getElementById('start').addEventListener('click', async () => {
  if(!isPlaying){
    isPlaying = true;
    clock.start();
    startTime = audioCtx.currentTime;
    if(audioSource) audioSource.start();
  }
});

document.getElementById('stop').addEventListener('click', () => {
  clock.stop();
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
});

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
  requestAnimationFrame(animate);
  update();
  renderer.render(scene, camera);
}

animate();