// slicer idea demo
// exploring how to break up a model into discrete meshes
// once again, I owe some credit to Google Gemini for fielding some questions I had and offering suggestions on strategy/algorithms/papers to look at
// https://github.com/dgreenheck/OpenFracture
// https://www.scitepress.org/papers/2017/60972/60972.pdf
// https://www.inf.ufpr.br/murilo/public/CAD-slicing.pdf

const container = document.getElementById('container');

const fov = 60;
const camera = new THREE.PerspectiveCamera(fov, container.clientWidth / container.clientHeight, 0.01, 1000);
camera.position.set(0, 4, 2);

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

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xeeeeee);
scene.add(camera);

// set up trackball control if needed
const controls = new THREE.TrackballControls(camera, renderer.domElement);
controls.rotateSpeed = 3.2;
controls.zoomSpeed = 1.2;
controls.panSpeed = 0.8;

const spotLight = new THREE.SpotLight(0xffffff);
spotLight.position.set(0, 40, -5);
spotLight.castShadow = true;
spotLight.shadow.mapSize.width = 1024;
spotLight.shadow.mapSize.height = 1024;
scene.add(spotLight);

//const pointLight = new THREE.PointLight(0xffffff, 1, 0);
//pointLight.position.set(2, 10, 2);
//pointLight.castShadow = true;
//scene.add(pointLight);

const hemiLight = new THREE.HemisphereLight(0xffffff);
hemiLight.position.set(0, 10, 0);
scene.add(hemiLight);

// add a plane and a sphere
const planeGeometry = new THREE.PlaneGeometry(25, 25);
const planeMaterial = new THREE.MeshLambertMaterial({color: 0x151C1D});
const plane = new THREE.Mesh(planeGeometry, planeMaterial);
plane.rotateX(-Math.PI / 2);
plane.receiveShadow = true;
plane.castShadow = true;
plane.name = 'ground';
scene.add(plane);

const sphereGeometry = new THREE.SphereGeometry(0.9, 32, 16);
const sphereMaterial = new THREE.MeshPhongMaterial();
const sphere = new THREE.Mesh(sphereGeometry, sphereMaterial);
sphere.receiveShadow = true;
sphere.castShadow = true;
sphere.position.x = 0;
sphere.position.y = 4;
sphere.position.z = 0;
sphere.material.wireframe = true;
//scene.add(sphere);

controls.target.copy(sphere.position);

const slicingPlane = new THREE.Plane(new THREE.Vector3(1, 0, 0), 0.1);
console.log(slicingPlane);

const sliceHelper = new THREE.PlaneHelper(slicingPlane, 25, 0xff0000);
scene.add(sliceHelper);

function meshVertexToWorldSpace(mesh, vertices, vertexIndex){
  mesh.updateMatrixWorld(true);
  const vertex = vertices[vertexIndex].clone();
  return mesh.localToWorld(vertex);
}

function addVertexMarker(vertex, color = 0x00ffff){
  const cubeGeo = new THREE.BoxGeometry(0.03, 0.03, 0.03);
  const cubeMat = new THREE.MeshStandardMaterial({color});
  const cube = new THREE.Mesh(cubeGeo, cubeMat);
  cube.position.copy(vertex);
  cube.name = 'vertexMarker';
  scene.add(cube);
}

// find vertices of the given geometry closest to the slicing plane
function generateSplitFaces(geometry){
  const verticesToSplitLeft = [];
  const vertexIndicesToSplitLeft = [];
  const verticesToSplitRight = [];
  const vertexIndicesToSplitRight = [];
  
  const vertices = geometry.vertices;
  
  vertices.forEach((v, idx) => {
    const worldSpaceVert = meshVertexToWorldSpace(selectedMesh, vertices, idx);
    
    // https://threejs.org/docs/?q=distancetopoin#Plane.distanceToPoint
    const distance = slicingPlane.distanceToPoint(worldSpaceVert);
    //console.log(distance);
    
    if(Math.abs(distance) <= 0.08){
      if(distance < 0){
        verticesToSplitLeft.push(worldSpaceVert);
        vertexIndicesToSplitLeft.push(idx);
      }else{
        verticesToSplitRight.push(worldSpaceVert);
        vertexIndicesToSplitRight.push(idx);
      }
    }
  });

  verticesToSplitLeft.forEach(v => addVertexMarker(v));
  verticesToSplitRight.forEach(v => addVertexMarker(v, 0xffff00));

  createNewFaceForSide(geometry, true, vertexIndicesToSplitLeft); // TODO: how do we know if we need to flip normals?
  createNewFaceForSide(geometry, false, vertexIndicesToSplitRight);
}

function createNewFaceForSide(geometry, flipNormal, vertexIndicesForSide){
  // create a new central vertex for triangulation
  // note that the formula below to find the central vertex really only works well
  // if all the points are equidistant from the center and evenly spaced.
  //
  // we're using it here for simplicity and because we just need some 
  // central point for triangulation purposes.
  const centralVertex = new THREE.Vector3();
  vertexIndicesForSide.forEach(vIdx => centralVertex.add(geometry.vertices[vIdx]));
  centralVertex.divideScalar(vertexIndicesForSide.length);
  
  // add central vertex
  const centralVertexIdx = geometry.vertices.length;
  geometry.vertices.push(centralVertex);
  
  // make the new triangles for the face
  for(let i = 0; i < vertexIndicesForSide.length; i++){
    // add new triangle face
    const currVertIdx = vertexIndicesForSide[i];
    const nextVertIdx = vertexIndicesForSide[(i + 1) % vertexIndicesForSide.length]; // wraparound
    const newFace = flipNormal ? 
      new THREE.Face3(centralVertexIdx, nextVertIdx, currVertIdx) : 
      new THREE.Face3(centralVertexIdx, currVertIdx, nextVertIdx);
    geometry.faces.push(newFace);
  }
  
  // recompute stuff
  geometry.computeFaceNormals();
  geometry.computeVertexNormals();
  geometry.verticesNeedUpdate = true;
  geometry.elementsNeedUpdate = true;
}

// clone and add a vertex from the original geometry to the new geometry.
// return the index of the added vertex (relative to the new geometry's vertices array)
function addVertexToGeometry(geometry, vertexToAdd){
  const vertClone = vertexToAdd.clone();
  geometry.vertices.push(vertClone);
  return geometry.vertices.length - 1;
}

function splitGeometry(geometry){
  // split the faces into left and right sections. we'll generate separate geometry for each.
  const leftGeo = new THREE.Geometry();
  const rightGeo = new THREE.Geometry();
  
  geometry.faces.forEach(f => {
    // determine what side the face falls into
    const vertexA = geometry.vertices[f.a];
    const vertexB = geometry.vertices[f.b];
    const vertexC = geometry.vertices[f.c];
    
    // for now, just assume the slicing plane is cutting the x-axis (so we have left and right sections across the x axis)
    const avgX = (vertexA.x + vertexB.x + vertexC.x) / 3;
    
    const isLeft = avgX < -slicingPlane.constant; // make negative because contant is inverted
    
    const targetGeo = isLeft ? leftGeo : rightGeo;
    
    // make a copy of each vertex and add it to the target geometry
    const aIdx = addVertexToGeometry(targetGeo, vertexA);
    const bIdx = addVertexToGeometry(targetGeo, vertexB);
    const cIdx = addVertexToGeometry(targetGeo, vertexC);
    
    // then add generate a new face and add to target geometry
    targetGeo.faces.push(new THREE.Face3(aIdx, bIdx, cIdx));
  });
  
  // important for material colors to take effect!
  leftGeo.computeVertexNormals();
  rightGeo.computeVertexNormals();
  
  return {leftGeo, rightGeo};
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

function update(){
  // move stuff around, etc.
  
  /*
  scene.children.forEach(c => {
    if(c.type === 'Mesh'){
      c.rotateY(Math.PI / (Math.random() * 8000));
    }
  });
  */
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

function animate(){
  controls.update(); // update trackball control
  requestAnimationFrame(animate);
  renderer.render(scene, camera);
  update();
}

animate();

let selectedMesh = null;
getModel('../models/f-18.glb').then(jetScene => {
  selectedMesh = jetScene.children.filter(o => o.type === 'Mesh')[0];
  selectedMesh.scale.set(0.5, 0.5, 0.5);
  scene.add(selectedMesh);
  selectedMesh.castShadow = true;
  selectedMesh.material.wireframe = true;
});

document.getElementById('splitMesh').addEventListener('click', () => {
  const sceneChildren = Array.from(scene.children);
  for(let child of sceneChildren){
    if(['leftMesh', 'rightMesh', 'vertexMarker'].includes(child.name)){
      scene.remove(child);
    }
  }
  
  const meshToSplit = selectedMesh;
  let meshGeometry = meshToSplit.geometry.clone();
  
  // note that this is using the legacy THREE.Geometry from three.js r120. with newer versions, we'd have to use
  // the attributes and indices properties of BufferGeometry (no vertices or faces attributes).
  if(meshGeometry.type === 'BufferGeometry'){
    meshGeometry = new THREE.Geometry().fromBufferGeometry(meshGeometry);
  }
  
  // generate new faces per side based on split first
  generateSplitFaces(meshGeometry);
  
  const {leftGeo, rightGeo} = splitGeometry(meshGeometry);
  
  const leftMat = new THREE.MeshStandardMaterial({color: 0xaaaaaa, side: THREE.DoubleSide});
  const rightMat = new THREE.MeshLambertMaterial({color: 0x111111, side: THREE.DoubleSide});
  
  const leftMesh = new THREE.Mesh(leftGeo, leftMat);
  leftMesh.position.set(-1.5, 4, 0);
  //leftMesh.material.wireframe = true;
  leftMesh.castShadow = true;
  leftMesh.name = 'leftMesh';
  
  const rightMesh = new THREE.Mesh(rightGeo, rightMat);
  rightMesh.position.set(1.5, 4, 0);
  rightMesh.castShadow = true;
  rightMesh.material.wireframe = true;
  rightMesh.name = 'rightMesh';
  
  scene.add(leftMesh);
  scene.add(rightMesh);
});

document.getElementById('moveSlicingPlane').addEventListener('change', (evt) => {
  const newVal = parseFloat(evt.target.value);
  slicingPlane.constant = -newVal;
});

document.getElementById('toggleSlicingPlaneHelper').addEventListener('change', (evt) => {
  sliceHelper.visible = evt.target.checked;
});
