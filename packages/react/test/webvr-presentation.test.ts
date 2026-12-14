import assert from "node:assert/strict";
import { test } from "node:test";
import {
  __resetWebVRPresentationForTests,
  enterWebVRPresentation,
  getWebVRPresentationElement,
  leaveWebVRPresentation,
} from "../src/webvr/presentation";

class FakeStyle {
  private values = new Map<string, string>();
  overflow = "";
  getPropertyValue(property: string) {
    return this.values.get(property) ?? "";
  }
  setProperty(property: string, value: string) {
    this.values.set(property, value);
  }
  removeProperty(property: string) {
    this.values.delete(property);
  }
}

class FakeElement {
  style = new FakeStyle();
  children: FakeElement[] = [];
  contains(node: FakeElement) {
    return node === this || this.children.includes(node);
  }
  requestFullscreen?: () => Promise<void>;
}

function installDom() {
  const previous = {
    document: globalThis.document,
    window: globalThis.window,
    HTMLElement: globalThis.HTMLElement,
  };
  const element = new FakeElement();
  let fullscreen: FakeElement | null = null;
  let releaseFullscreen: (() => void) | null = null;
  element.requestFullscreen = () =>
    new Promise<void>((resolve) => {
      releaseFullscreen = () => {
        fullscreen = element;
        resolve();
      };
    });
  const documentStub = {
    fullscreenEnabled: true,
    fullscreenElement: null as FakeElement | null,
    documentElement: { style: new FakeStyle() },
    body: { style: new FakeStyle() },
    addEventListener() {},
    removeEventListener() {},
    exitFullscreen: async () => {
      fullscreen = null;
      documentStub.fullscreenElement = null;
    },
  };
  Object.defineProperty(globalThis, "HTMLElement", {
    configurable: true,
    value: FakeElement,
  });
  Object.defineProperty(globalThis, "document", {
    configurable: true,
    value: documentStub,
  });
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: { matchMedia: () => ({ matches: false }) },
  });
  return {
    element,
    documentStub,
    finishFullscreen() {
      releaseFullscreen?.();
      documentStub.fullscreenElement = fullscreen;
    },
    restore() {
      __resetWebVRPresentationForTests();
      for (const [key, value] of Object.entries(previous)) {
        if (value === undefined) Reflect.deleteProperty(globalThis, key);
        else Object.defineProperty(globalThis, key, { configurable: true, value });
      }
    },
  };
}

test("leaving VR during a pending fullscreen request does not reapply presentation", async () => {
  const dom = installDom();
  try {
    const entering = enterWebVRPresentation(dom.element as unknown as HTMLElement, false);
    await Promise.resolve();
    assert.equal(getWebVRPresentationElement(), dom.element);
    assert.equal(dom.element.style.getPropertyValue("position"), "fixed");
    leaveWebVRPresentation();
    assert.equal(getWebVRPresentationElement(), null);
    assert.equal(dom.element.style.getPropertyValue("position"), "");
    dom.finishFullscreen();
    await entering;
    assert.equal(getWebVRPresentationElement(), null);
    assert.equal(dom.element.style.getPropertyValue("position"), "");
    assert.equal(dom.documentStub.fullscreenElement, null);
  } finally {
    dom.restore();
  }
});

test("a late fullscreen completion does not replace a newer presentation", async () => {
  const dom = installDom();
  try {
    const first = enterWebVRPresentation(dom.element as unknown as HTMLElement, false);
    leaveWebVRPresentation();
    dom.element.requestFullscreen = async () => {
      dom.documentStub.fullscreenElement = dom.element;
    };
    const second = enterWebVRPresentation(dom.element as unknown as HTMLElement, false);
    await second;
    assert.equal(getWebVRPresentationElement(), dom.element);
    assert.equal(dom.element.style.getPropertyValue("position"), "fixed");
    dom.finishFullscreen();
    await first;
    assert.equal(getWebVRPresentationElement(), dom.element);
    assert.equal(dom.element.style.getPropertyValue("position"), "fixed");
    assert.equal(dom.documentStub.documentElement.style.overflow, "hidden");
  } finally {
    dom.restore();
  }
});
