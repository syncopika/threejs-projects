// MIDI-to-mesh-movement mapping idea using tonejs/midi
// https://github.com/Tonejs/Midi/

const container = document.getElementById('container');

const fov = 60;
const camera = new THREE.PerspectiveCamera(fov, container.clientWidth / container.clientHeight, 0.01, 1000);
camera.position.set(0, 4, 10);

// optional stuff
//const keyboard = new THREEx.KeyboardState();
//const raycaster = new THREE.Raycaster();
//const mouse = new THREE.Vector2();
const clock = new THREE.Clock();

/* set up trackball control if needed
const controls = new THREE.TrackballControls(camera, renderer.domElement);
controls.rotateSpeed = 3.2;
controls.zoomSpeed = 1.2;
controls.panSpeed = 0.8;
*/

const loadingManager = new THREE.LoadingManager();
setupLoadingManager(loadingManager);

const loader = new THREE.GLTFLoader(loadingManager);

const renderer = new THREE.WebGLRenderer({antialias: true});
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.setSize(container.clientWidth, container.clientHeight);    
container.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xeeeeee);
scene.add(camera);

const spotLight = new THREE.SpotLight(0xffffff);
spotLight.position.set(-5, 16, 0);
spotLight.castShadow = true;
spotLight.shadow.mapSize.width = 1024;
spotLight.shadow.mapSize.height = 1024;
scene.add(spotLight);

const hemiLight = new THREE.HemisphereLight(0x222222);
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
sphere.position.z = 0;
scene.add(sphere);

// snare drum
const sphereGeometry2 = new THREE.SphereGeometry(0.4, 32, 16);
const sphereMaterial2 = new THREE.MeshPhongMaterial({color: '#00f101'});
const sphere2 = new THREE.Mesh(sphereGeometry2, sphereMaterial2);
sphere2.receiveShadow = true;
sphere2.castShadow = true;
sphere2.position.x = 1;
sphere2.position.y = 4;
sphere2.position.z = 0.8;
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

//console.log(bassDrum);

let currBassDrumNoteIdx = 0;
let currSnareDrumNoteIdx = 0;

let startTime = null;
let elapsedTime = null;

// set up web audio stuff
const audioCtx = new (window.AudioContext || window.webkitAudioContext)();

let audioSource;
let audioFileUrl;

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

function update(){
  if(isPlaying && bassDrum && snareDrum){
    const clockDelta = clock.getDelta();
    const delta = clockDelta * 1000; // in milliseconds
    elapsedTime += delta;
    
    const currBassDrumNote = bassDrum[currBassDrumNoteIdx];
    const currSnareDrumNote = snareDrum[currSnareDrumNoteIdx];
    
    if(currBassDrumNote){
      if(startTime + elapsedTime >= startTime + currBassDrumNote.end){
        // if done playing current note, move on to next one
        sphere.position.y = 4;
        currBassDrumNoteIdx++;
      }else{
        sphere.position.lerp(
          new THREE.Vector3(sphere.position.x, 10, sphere.position.z), 
          clockDelta //(startTime + elapsedTime) / (startTime + currBassDrumNote.end)
        );
      }
    }
    
    if(currSnareDrumNote){
      if(startTime + elapsedTime >= startTime + currSnareDrumNote.end){
        sphere2.position.y = 4;
        currSnareDrumNoteIdx++;
      }else{
        sphere2.position.lerp(
          new THREE.Vector3(sphere2.position.x, 10, sphere2.position.z), 
          clockDelta //(startTime + elapsedTime) / (startTime + currSnareDrumNote.end)
        );
      }
    }
    
    //console.log(`startTime: ${startTime}, elapsedTime: ${elapsedTime}, curr bass drum note end: ${startTime + currBassDrumNote.end}, curr snare drum note end: ${startTime + currSnareDrumNote.end}`);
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
    if(audioSource) setTimeout(() => audioSource.start(), 500); // super hacky and unreliable but somewhat useful for testing/checking things. remove when things are in a better state.
    clock.start();
    startTime = Date.now();
    elapsedTime = 0;
  }
});

document.getElementById('stop').addEventListener('click', () => {
  isPlaying = false;
  currBassDrumNoteIdx = 0;
  currSnareDrumNoteIdx = 0;
  startTime = null;
  elapsedTime = null;
  clock.stop();
  sphere.position.y = 4;
  sphere2.position.y = 4;
  if(audioSource){
    audioSource.stop();
    // reload since we can't restart buffer source
    loadAudioFile(audioFileUrl);
  }
});

function animate(){
  //controls.update(); // update trackball control
  requestAnimationFrame(animate);
  renderer.render(scene, camera);
  update();
}

animate();