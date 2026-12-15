import { LinearGradient } from 'expo-linear-gradient';
import React from 'react';
import { StyleSheet, View } from 'react-native';

/**
 * One quiet canvas behind every worker screen — auth, tabs, and detail.
 * Cards sit on top in white, so the page itself stays a single color.
 */
export const hiveFlowCanvas = '#F5F7F8';

export function HiveFlowBackground() {
  return (
    <View style={styles.root} pointerEvents="none" accessibilityElementsHidden>
      <LinearGradient
        colors={[hiveFlowCanvas, hiveFlowCanvas]}
        start={{ x: 0, y: 0 }}
        end={{ x: 0, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: hiveFlowCanvas,
  },
});
