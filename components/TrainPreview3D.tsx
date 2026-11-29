"use client";
import { useEffect, useRef } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { createTrainModel, disposeTrainModel, trainLivery } from "@/lib/train3d";

const NAMES: Record<string, string> = {
  frecciarossa: "Frecciarossa 1000", frecciargento: "Frecciargento", italo: "Italo AGV",
  intercity: "Intercity", regionale: "Regionale Rock", sta: "Regionale STA",
};

/** Hero object of the train card: the rolling stock of this category, on its own track. */
export default function TrainPreview3D({ category, operator, theme = "light" }: { category: string; operator: string; status?: string; delay?: number | null; theme?: "light" | "dark" }) {
  const mount = useRef<HTMLDivElement>(null);
  const livery = trainLivery(category, operator);
  useEffect(() => {
    const holder = mount.current;
    if (!holder) return;
    const dark = theme === "dark";
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = dark ? 0.95 : 1.05;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    holder.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = env;
    scene.add(new THREE.HemisphereLight(0xffffff, dark ? 0x20242c : 0x9a9ea6, dark ? 0.7 : 1.1));
    const sun = new THREE.DirectionalLight(0xffffff, dark ? 1.8 : 2.4);
    sun.position.set(18, 14, 30);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -40, right: 40, top: 40, bottom: -40, near: 1, far: 120 });
    scene.add(sun);

    // Ground, ballast and track: two rails with sleepers, so the train stands on something real.
    const world = new THREE.Group();
    scene.add(world);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.ShadowMaterial({ opacity: dark ? 0.5 : 0.22 }));
    ground.receiveShadow = true;
    world.add(ground);
    const ballast = new THREE.Mesh(new THREE.BoxGeometry(4.6, 140, 0.25), new THREE.MeshStandardMaterial({ color: dark ? 0x2a2d33 : 0xb9b6ae, roughness: 1 }));
    ballast.position.set(0, -20, 0.12);
    ballast.receiveShadow = true;
    world.add(ballast);
    const sleeperMat = new THREE.MeshStandardMaterial({ color: dark ? 0x3a3c42 : 0x8b8f94, roughness: 0.9 });
    const sleepers = new THREE.InstancedMesh(new THREE.BoxGeometry(2.6, 0.26, 0.16), sleeperMat, 220);
    const m4 = new THREE.Matrix4();
    for (let i = 0; i < 220; i++) { m4.makeTranslation(0, -88 + i * 0.62, 0.3); sleepers.setMatrixAt(i, m4); }
    sleepers.receiveShadow = true;
    world.add(sleepers);
    const railMat = new THREE.MeshStandardMaterial({ color: 0xb8bcc2, metalness: 0.9, roughness: 0.3 });
    for (const x of [-0.72, 0.72]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 140, 0.16), railMat);
      rail.position.set(x, -20, 0.44);
      world.add(rail);
    }

    const model = createTrainModel(livery, undefined, { cars: 2 });
    model.traverse(o => { if (o instanceof THREE.Mesh) { o.castShadow = true; } });
    const length = model.userData.length as number;
    model.position.y = -length / 2 + 26; // keep the head car in frame, the second car trails out of view
    world.add(model);

    const camera = new THREE.PerspectiveCamera(26, 1, 0.5, 400);
    camera.up.set(0, 0, 1);
    const target = new THREE.Vector3(0, 14, 2.2);
    const place = (t: number) => {
      const a = -0.62 + Math.sin(t * 0.00025) * 0.07;
      camera.position.set(Math.cos(a) * 42 * -1, 14 + Math.sin(a) * -42, 13);
      camera.position.set(target.x + 38 * Math.sin(-a), target.y + 38 * Math.cos(-a), 11);
      camera.lookAt(target);
    };
    place(0);

    const resize = () => {
      const width = holder.clientWidth, height = holder.clientHeight;
      if (!width || !height) return;
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.render(scene, camera);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(holder);
    resize();
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let frame = 0;
    const draw = (t: number) => { place(t); renderer.render(scene, camera); frame = requestAnimationFrame(draw); };
    if (!reduced) frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame); observer.disconnect(); disposeTrainModel(model);
      world.traverse(o => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); } });
      env.dispose(); pmrem.dispose(); renderer.dispose(); holder.removeChild(renderer.domElement);
    };
  }, [livery, theme]);
  return <div className="train-preview">
    <div ref={mount} className="train-preview-canvas" role="img" aria-label={`Modello 3D indicativo: ${NAMES[livery]}`} />
    <div className="train-preview-caption"><b>{NAMES[livery]}</b><span>Modello indicativo della categoria</span></div>
  </div>;
}
