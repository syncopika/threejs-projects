// slicer idea demo
// exploring how to break up a model into discrete meshes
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
//scene.add(spotLight);

//const pointLight = new THREE.PointLight(0xffffff, 1, 0);
//pointLight.position.set(2, 10, 2);
//pointLight.castShadow = true;
//scene.add(pointLight);

const hemiLight = new THREE.HemisphereLight(0xffffff);
hemiLight.position.set(0, 10, 0);
scene.add(hemiLight);

// add a plane and a sphere
const planeGeometry = new THREE.PlaneGeometry(25, 25);
const planeMaterial = new THREE.MeshLambertMaterial({color: 0x055C9D});
const plane = new THREE.Mesh(planeGeometry, planeMaterial);
plane.rotateX(-Math.PI / 2);
plane.receiveShadow = true;
plane.castShadow = true;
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
scene.add(sphere);

controls.target.copy(sphere.position);

/* add a plane to slice the mesh
const slicingPlaneGeo = new THREE.PlaneGeometry(2, 2);
const slicingPlaneMat = new THREE.MeshStandardMaterial({color: 0xff0000, side: THREE.DoubleSide});
const slicingPlaneMesh = new THREE.Mesh(slicingPlaneGeo, slicingPlaneMat);
slicingPlaneMesh.rotateY(-Math.PI / 2);
slicingPlaneMesh.translateY(4);
slicingPlaneMesh.translateZ(-0.1);
scene.add(slicingPlaneMesh);
*/

const slicingPlane = new THREE.Plane(new THREE.Vector3(1, 0, -0.1));
const sliceHelper = new THREE.PlaneHelper(slicingPlane, 25, 0xff0000);
scene.add(sliceHelper);

function meshVertexToWorldSpace(mesh, vertexIndex){
  mesh.updateMatrixWorld(true); // TODO: verify if this is actually necessary
  const vertex = mesh.geometry.vertices[vertexIndex].clone();
  return mesh.localToWorld(vertex);
}

function addVertexMarker(vertex, color = 0x00ffff){
  const cubeGeo = new THREE.BoxGeometry(0.03, 0.03, 0.03);
  const cubeMat = new THREE.MeshStandardMaterial({color});
  const cube = new THREE.Mesh(cubeGeo, cubeMat);
  cube.position.copy(vertex);
  scene.add(cube);
}

// find vertices of the sphere closest to the slicing plane
console.log(sphere.geometry);
const verticesToSplitLeft = [];
const vertexIndicesToSplitLeft = [];
const verticesToSplitRight = [];
const vertexIndicesToSplitRight = [];
sphere.geometry.vertices.forEach((v, idx) => {
  const worldSpaceVert = meshVertexToWorldSpace(sphere, idx);
  
  // https://threejs.org/docs/?q=distancetopoin#Plane.distanceToPoint
  const distance = slicingPlane.distanceToPoint(worldSpaceVert);
  //console.log(distance);
  
  if(Math.abs(distance) <= 0.089){
    console.log('adding vertex marker');
    //addVertexMarker(worldSpaceVert);
    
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

createNewFaceForSide(sphere.geometry, false, vertexIndicesToSplitLeft);
createNewFaceForSide(sphere.geometry, false, vertexIndicesToSplitRight);

function createNewFaceForSide(geometry, flipNormal, vertexIndicesForSide){
  // create a new central vertex for triangulation
  // note that the formula below to find the central vertex really only works well
  // if all the points are equidistant from the center and evenly spaced.  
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
    // add 3 new vertex indices (which includes the new central vertex) for a new triangle in to faceIndices, which will represent an index array (not position)
    const currVertIdx = vertexIndicesForSide[i];
    const nextVertIdx = vertexIndicesForSide[(i + 1) % vertexIndicesForSide.length]; // wraparound
    const newFace = flipNormal ? new THREE.Face3(centralVertexIdx, nextVertIdx, currVertIdx) : new THREE.Face3(centralVertexIdx, currVertIdx, nextVertIdx);
    geometry.faces.push(newFace);
  }
  
  // recompute stuff
  geometry.computeFaceNormals();
  geometry.computeVertexNormals();
  geometry.verticesNeedUpdate = true;
  geometry.elementsNeedUpdate = true;
}

// TODO: how to make separate meshes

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