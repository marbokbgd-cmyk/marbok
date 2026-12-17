import { useState, useEffect, useRef } from "react";
import { decode } from "@/utils/ean.mjs";
export default function Scanner({ onCode }) {
  const ref = useRef(),
    callback = useRef(onCode);
  callback.current = onCode;
  const [active, set] = useState(false),
    [error, fail] = useState(false);
  useEffect(() => {
    if (!active) return;
    let stopped = false,
      timer,
      stream;
    const close = () => {
      stopped = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
    async function run() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: "environment" },
            width: { ideal: 1280 },
          },
          audio: false,
        });
        if (stopped) {
          close();
          return;
        }
        const video = ref.current;
        video.srcObject = stream;
        await video.play();
        const canvas = document.createElement("canvas"),
          ctx = canvas.getContext("2d", { willReadFrequently: true });
        let detector, previous;
        try {
          detector = new window.BarcodeDetector({
            formats: ["ean_13", "ean_8", "upc_a", "code_128"],
          });
        } catch {}
        async function frame() {
          if (stopped) return;
          try {
            let code;
            if (detector) {
              try {
                code = (await detector.detect(video))[0]?.rawValue;
              } catch {
                detector = null;
              }
            }
            if (!code && video.videoWidth) {
              canvas.width = video.videoWidth;
              canvas.height = 1;
              for (const y of [0.5, 0.45, 0.55]) {
                ctx.drawImage(
                  video,
                  0,
                  video.videoHeight * y,
                  video.videoWidth,
                  1,
                  0,
                  0,
                  canvas.width,
                  1,
                );
                const pixels = ctx.getImageData(0, 0, canvas.width, 1).data;
                code = decode(pixels.filter((_, i) => i % 4 === 1));
                if (code) break;
              }
            }
            if (stopped) return;
            if (code && previous === code) {
              close();
              set(false);
              callback.current(code);
              return;
            }
            previous = code;
            timer = setTimeout(frame, 180);
          } catch {
            close();
            fail(true);
            set(false);
          }
        }
        frame();
      } catch {
        if (!stopped) {
          close();
          fail(true);
          set(false);
        }
      }
    }
    run();
    return close;
  }, [active]);
  return (
    <>
      <button
        type="button"
        onClick={() => {
          fail(false);
          set(!active);
        }}
      >
        {active ? "Zatvori kameru" : "Skeniraj"}
      </button>
      {active && (
        <div>
          <video
            muted
            playsInline
            ref={ref}
            style={{ width: "100%", maxWidth: 400 }}
          />
          <p>Postavite barkod vodoravno u sredinu slike.</p>
        </div>
      )}
      {error && <small>Kamera nije dostupna. Unesite šifru ručno.</small>}
    </>
  );
}
