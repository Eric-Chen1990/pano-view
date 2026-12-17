import assert from "node:assert/strict";
import { test } from "node:test";
import { containedImageRect } from "../src/image-anchor-fields";

test("containedImageRect maps object-fit contain boxes without letterbox bleed", () => {
  const wide = {
    naturalWidth: 400,
    naturalHeight: 200,
    clientWidth: 200,
    clientHeight: 200,
  } as HTMLImageElement;
  assert.deepEqual(containedImageRect(wide), {
    left: 0,
    top: 50,
    width: 200,
    height: 100,
  });

  const tall = {
    naturalWidth: 100,
    naturalHeight: 200,
    clientWidth: 200,
    clientHeight: 100,
  } as HTMLImageElement;
  assert.deepEqual(containedImageRect(tall), {
    left: 75,
    top: 0,
    width: 50,
    height: 100,
  });

  assert.equal(
    containedImageRect({
      naturalWidth: 0,
      naturalHeight: 100,
      clientWidth: 100,
      clientHeight: 100,
    } as HTMLImageElement),
    null,
  );
});
