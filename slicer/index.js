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
const verticesToSplitRight = [];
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
    }else{
      verticesToSplitRight.push(worldSpaceVert);
    }
  }
});

verticesToSplitLeft.forEach(v => addVertexMarker(v));
verticesToSplitRight.forEach(v => addVertexMarker(v, 0xffff00));

// TODO: after we get vertices closest to the slicing plane,
// figure out which and how to create new faces to make separate meshes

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