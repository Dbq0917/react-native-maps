import {Animated} from 'react-native';
import AnimatedRegion from '../src/AnimatedRegion';

const VALUES = {
  latitude: 5,
  longitude: 5,
  latitudeDelta: 0,
  longitudeDelta: 0,
};

describe('AnimatedRegion', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it('converts numbers to instances of Animated.Value', () => {
    const animatedRegion = new AnimatedRegion(VALUES);

    expect(animatedRegion.latitude instanceof Animated.Value).toBe(true);
    expect(animatedRegion.longitude instanceof Animated.Value).toBe(true);
    expect(animatedRegion.latitudeDelta instanceof Animated.Value).toBe(true);
    expect(animatedRegion.longitudeDelta instanceof Animated.Value).toBe(true);

    const values = animatedRegion.__getValue();

    expect(values.latitude).toEqual(VALUES.latitude);
    expect(values.longitude).toEqual(VALUES.longitude);
    expect(values.longitudeDelta).toEqual(VALUES.longitudeDelta);
    expect(values.latitudeDelta).toEqual(VALUES.latitudeDelta);
  });

  it('uses Animated.Value instances', () => {
    const animatedRegion = new AnimatedRegion({
      latitude: new Animated.Value(VALUES.latitude),
      longitude: new Animated.Value(VALUES.longitude),
    });

    expect(animatedRegion.latitude instanceof Animated.Value).toBe(true);
    expect(animatedRegion.longitude instanceof Animated.Value).toBe(true);
    expect(animatedRegion.latitudeDelta instanceof Animated.Value).toBe(true);
    expect(animatedRegion.longitudeDelta instanceof Animated.Value).toBe(true);

    const values = animatedRegion.__getValue();

    expect(values.latitude).toEqual(VALUES.latitude);
    expect(values.longitude).toEqual(VALUES.longitude);
    expect(values.longitudeDelta).toEqual(VALUES.longitudeDelta);
    expect(values.latitudeDelta).toEqual(VALUES.latitudeDelta);
  });

  it('uses defaults converted to Animated.Value instances when none are supplied', () => {
    const animatedRegion = new AnimatedRegion({});

    expect(animatedRegion.latitude instanceof Animated.Value).toBe(true);
    expect(animatedRegion.longitude instanceof Animated.Value).toBe(true);
    expect(animatedRegion.latitudeDelta instanceof Animated.Value).toBe(true);
    expect(animatedRegion.longitudeDelta instanceof Animated.Value).toBe(true);

    const values = animatedRegion.__getValue();

    expect(values.latitude).toEqual(0);
    expect(values.longitude).toEqual(0);
    expect(values.longitudeDelta).toEqual(VALUES.longitudeDelta);
    expect(values.latitudeDelta).toEqual(VALUES.latitudeDelta);
  });

  it('merges same-frame region updates into one notification', () => {
    jest.useFakeTimers();
    const animatedRegion = new AnimatedRegion(VALUES);
    const listener = jest.fn();
    animatedRegion.addListener(listener);

    const first = {...VALUES, latitude: 6};
    const last = {...VALUES, latitude: 7};
    animatedRegion.setValue(first);
    animatedRegion.setValue(last);

    expect(listener).not.toHaveBeenCalled();

    jest.advanceTimersByTime(16);

    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith(last);
  });

  it('flushes the pending region before stopping', () => {
    const animatedRegion = new AnimatedRegion(VALUES);
    const pending = {...VALUES, longitude: 8};

    animatedRegion.setValue(pending);

    const callback = jest.fn();
    animatedRegion.stopAnimation(callback);

    expect(animatedRegion.__getValue()).toEqual(pending);
    expect(callback).toHaveBeenCalledTimes(1);
    expect(callback).toHaveBeenCalledWith(pending);
  });
});
