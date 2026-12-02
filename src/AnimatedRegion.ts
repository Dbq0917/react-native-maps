import {Animated} from 'react-native';
import type {Region} from './sharedTypes';
import {cancelFrame, scheduleFrame} from './FrameScheduler';

const AnimatedWithChildren = Object.getPrototypeOf(Animated.ValueXY);
if (__DEV__) {
  if (AnimatedWithChildren.name !== 'AnimatedWithChildren') {
    console.error(
      'AnimatedRegion could not obtain AnimatedWithChildren base class',
    );
  }
}

const configTypes: (keyof Region)[] = [
  'latitude',
  'longitude',
  'latitudeDelta',
  'longitudeDelta',
];

const defaultValues = {
  // probably want to come up with better defaults
  latitude: 0,
  longitude: 0,
  latitudeDelta: 0,
  longitudeDelta: 0,
};

let _uniqueId = 1;

type TValueIn = number | Animated.Value | undefined;

type Props = Partial<Region> | undefined;

type RegionListener = {
  callback: (region: Region) => void;
  latitude: string;
  longitude: string;
  latitudeDelta: string;
  longitudeDelta: string;
};

const getAnimatedValue = (valueIn: TValueIn, fallback: number) => {
  if (valueIn instanceof Animated.Value) {
    return valueIn;
  } else if (typeof valueIn === 'number') {
    return new Animated.Value(valueIn);
  }
  return new Animated.Value(fallback);
};

export default class AnimatedMapRegion extends AnimatedWithChildren {
  private _pendingRegion: Region | null = null;
  private _frameScheduled = false;
  private _isCommittingRegion = false;
  private _regionListeners: Record<string, RegionListener>;

  constructor(valueIn: Props = {}) {
    super();
    this.latitude = getAnimatedValue(valueIn.latitude, defaultValues.latitude);
    this.longitude = getAnimatedValue(
      valueIn.longitude,
      defaultValues.longitude,
    );
    this.latitudeDelta = getAnimatedValue(
      valueIn.latitudeDelta,
      defaultValues.latitudeDelta,
    );
    this.longitudeDelta = getAnimatedValue(
      valueIn.longitudeDelta,
      defaultValues.longitudeDelta,
    );
    this._regionListeners = {};
  }

  setValue(value: Region) {
    this._pendingRegion = {
      latitude: value.latitude,
      longitude: value.longitude,
      latitudeDelta: value.latitudeDelta,
      longitudeDelta: value.longitudeDelta,
    };
    if (!this._frameScheduled) {
      this._frameScheduled = true;
      scheduleFrame(this._commitPendingRegion);
    }
  }

  private _commitPendingRegion = () => {
    this._frameScheduled = false;
    const region = this._pendingRegion;
    if (!region) {
      return;
    }

    this._pendingRegion = null;
    this._applyRegion(region);
  };

  private _applyRegion(value: Region) {
    this._isCommittingRegion = true;
    this.latitude._value = value.latitude;
    this.longitude._value = value.longitude;
    this.latitudeDelta._value = value.latitudeDelta;
    this.longitudeDelta._value = value.longitudeDelta;
    this._isCommittingRegion = false;

    const region = this._readValue();
    (this as any).__callListeners(region);

    for (const listener of Object.values(this._regionListeners)) {
      listener.callback(region);
    }
  }

  private _flushPendingRegion() {
    cancelFrame(this._commitPendingRegion);
    this._commitPendingRegion();
  }

  setOffset(offset: Region) {
    this._flushPendingRegion();
    this.latitude.setOffset(offset.latitude);
    this.longitude.setOffset(offset.longitude);
    this.latitudeDelta.setOffset(offset.latitudeDelta);
    this.longitudeDelta.setOffset(offset.longitudeDelta);
  }

  flattenOffset() {
    this._flushPendingRegion();
    this.latitude.flattenOffset();
    this.longitude.flattenOffset();
    this.latitudeDelta.flattenOffset();
    this.longitudeDelta.flattenOffset();
  }

  private _readValue() {
    return {
      latitude: this.latitude.__getValue(),
      longitude: this.longitude.__getValue(),
      latitudeDelta: this.latitudeDelta.__getValue(),
      longitudeDelta: this.longitudeDelta.__getValue(),
    };
  }

  private __getValue() {
    this._flushPendingRegion();
    return this._readValue();
  }

  // @ts-ignore
  private __attach() {
    this.latitude.__addChild(this);
    this.longitude.__addChild(this);
    this.latitudeDelta.__addChild(this);
    this.longitudeDelta.__addChild(this);
  }

  // @ts-ignore
  private __detach() {
    this.latitude.__removeChild(this);
    this.longitude.__removeChild(this);
    this.latitudeDelta.__removeChild(this);
    this.longitudeDelta.__removeChild(this);
  }

  stopAnimation(callback: (region: Region) => void) {
    this._flushPendingRegion();
    this.latitude.stopAnimation();
    this.longitude.stopAnimation();
    this.latitudeDelta.stopAnimation();
    this.longitudeDelta.stopAnimation();
    callback && callback(this.__getValue());
  }

  addListener(callback: (region: Region) => void) {
    const id = String(_uniqueId++);
    const jointCallback = () => {
      if (!this._isCommittingRegion) {
        callback(this.__getValue());
      }
    };
    this._regionListeners[id] = {
      callback,
      latitude: this.latitude.addListener(jointCallback),
      longitude: this.longitude.addListener(jointCallback),
      latitudeDelta: this.latitudeDelta.addListener(jointCallback),
      longitudeDelta: this.longitudeDelta.addListener(jointCallback),
    };
    return id;
  }

  removeListener(id: string) {
    this.latitude.removeListener(this._regionListeners[id].latitude);
    this.longitude.removeListener(this._regionListeners[id].longitude);
    this.latitudeDelta.removeListener(this._regionListeners[id].latitudeDelta);
    this.longitudeDelta.removeListener(
      this._regionListeners[id].longitudeDelta,
    );
    delete this._regionListeners[id];
  }

  spring(config: Animated.SpringAnimationConfig & Region) {
    this._flushPendingRegion();
    const animations = [];
    for (const type of configTypes) {
      if (config.hasOwnProperty(type)) {
        animations.push(
          Animated.spring(this[type], {
            ...config,
            toValue: config[type],
            // may help to eliminate some dev warnings and perf issues
            useNativeDriver: !!config?.useNativeDriver,
          }),
        );
      }
    }
    return Animated.parallel(animations);
  }

  timing(config: Animated.TimingAnimationConfig & Region) {
    this._flushPendingRegion();
    const animations = [];
    for (const type of configTypes) {
      if (config.hasOwnProperty(type)) {
        animations.push(
          Animated.timing(this[type], {
            ...config,
            toValue: config[type],
            // may help to eliminate some dev warnings and perf issues
            useNativeDriver: !!config?.useNativeDriver,
          }),
        );
      }
    }
    return Animated.parallel(animations);
  }
}
