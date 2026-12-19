import GameStage from './components/GameStage';
import ReferenceGallery from './components/ReferenceGallery';
import SpriteGallery from './components/SpriteGallery';

export default function App() {
  return (
    <>
      <header className="stage">
        <div className="wrap">
          <div className="top">
            <h1>Temple Rush</h1>
            <p>The explorer, played by ExplorerAnimator from her transparent sprite sheets over the jungle scene.</p>
          </div>
          <GameStage />
        </div>
      </header>
      <section>
        <div className="wrap">
          <h2>Ten sprite sheets, one character</h2>
          <p>
            Each sheet is a single row of 512 × 512 frames on a transparent background, rendered from the same 3D model,
            camera and lights. Times are per frame.
          </p>
          <SpriteGallery />
        </div>
      </section>
      <section>
        <div className="wrap">
          <h2>Character references</h2>
          <p>Turnaround and key poses from the same model as the sprites.</p>
          <ReferenceGallery />
        </div>
      </section>
    </>
  );
}
