"use client";
import { useEffect, useRef } from "react";
import * as THREE from "three";
import { createTrainModel, disposeTrainModel, trainFamily } from "@/lib/train3d";

export default function TrainPreview3D({ category, operator, status, delay }: { category: string; operator: string; status: string; delay: number | null }) {
  const mount = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const holder = mount.current;
    if (!holder) return;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xe6f0eb);
    const camera = new THREE.PerspectiveCamera(33, 1, 0.1, 100);
    camera.position.set(2.8, 4.1, 2.5);
    camera.up.set(0, 0, 1);
    camera.lookAt(0, 0, 0.13);
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    holder.appendChild(renderer.domElement);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x5f8175, 2.1));
    const light = new THREE.DirectionalLight(0xffffff, 2.2);
    light.position.set(-3, 4, 7);
    scene.add(light);
    const tone = status === "canceled" ? "gray" : (delay ?? 0) >= 900 ? "red" : (delay ?? 0) >= 300 ? "amber" : "green";
    const model = createTrainModel(trainFamily(category, operator), tone);
    scene.add(model);
    const resize = () => { const width = holder.clientWidth; const height = holder.clientHeight; if (!width || !height) return; renderer.setSize(width, height, false); camera.aspect = width / height; camera.updateProjectionMatrix(); renderer.render(scene, camera); };
    const observer = new ResizeObserver(resize);
    observer.observe(holder);
    resize();
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let frame = 0;
    const draw = (time: number) => { model.rotation.z = Math.sin(time * 0.00042) * 0.18; renderer.render(scene, camera); frame = requestAnimationFrame(draw); };
    if (!reduced) frame = requestAnimationFrame(draw);
    return () => { cancelAnimationFrame(frame); observer.disconnect(); disposeTrainModel(model); renderer.dispose(); holder.removeChild(renderer.domElement); };
  }, [category, operator, status, delay]);
  return <div className="train-preview"><div ref={mount} className="train-preview-canvas" role="img" aria-label={`Rappresentazione tridimensionale indicativa di un treno ${category}`} /><div className="train-preview-caption"><b>ANTEPRIMA 3D · {category}</b><span>Forma indicativa della categoria; modello fisico e foto non identificati dal feed.</span></div></div>;
}
