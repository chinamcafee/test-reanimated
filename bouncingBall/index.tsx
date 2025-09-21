import React, { useMemo, useRef } from 'react';
import { View, StyleSheet, Dimensions, ViewStyle, StatusBar } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  useAnimatedReaction,
} from 'react-native-reanimated';

// Get screen size; account for status bar height
const windowDimensions = Dimensions.get('window');
const screenWidth = windowDimensions.width;
const screenHeight = windowDimensions.height + (StatusBar.currentHeight ? StatusBar.currentHeight : 0); // add status bar height

// Mark utility functions as worklets
const getRangeFromMinToMax = (min: number, max: number): number => {
    'worklet';
    return Math.floor(Math.random() * (max - min) + min);
};

const getInitialSpeed = (minSpeed: number, maxSpeed: number): number => {
    'worklet';
    const direction = Math.random() > 0.5 ? 1 : -1;
    // Reduce initial speed scale
    return direction * (getRangeFromMinToMax(minSpeed, maxSpeed) * 0.008);
};

// Collision detection: improved accuracy for small balls
const checkCollision = (
    pos1: { x: number; y: number },
    pos2: { x: number; y: number },
    size1: number,
    size2: number
): boolean => {
    'worklet';
    if (!pos1 || !pos2) return false;
    
    // Distance between centers
    const dx = pos1.x - pos2.x;
    const dy = pos1.y - pos2.y;
    const distance = Math.sqrt(dx * dx + dy * dy);
    
    // Sum of radii
    const radius1 = size1 * 0.5;
    const radius2 = size2 * 0.5;
    const minDistance = radius1 + radius2;
    
    // Stricter collision detection for small balls
    const smallBallThreshold = 50; // size threshold for small balls
    const precisionFactor = (size1 < smallBallThreshold || size2 < smallBallThreshold) ? 0.98 : 1.0;
    
    // More precise distance comparison
    return distance <= minDistance * precisionFactor;
};

// Collision resolution: optimize response
const resolveCollision = (
    pos1: { x: number; y: number },
    pos2: { x: number; y: number },
    vel1: { x: number; y: number },
    vel2: { x: number; y: number },
    size1: number,
    size2: number
): { v1: { x: number; y: number }; v2: { x: number; y: number } } => {
    'worklet';
    if (!pos1 || !pos2 || !vel1 || !vel2) {
        return { v1: vel1, v2: vel2 };
    }

    const dx = pos1.x - pos2.x;
    const dy = pos1.y - pos2.y;
    const distance = Math.sqrt(dx * dx + dy * dy);
    
    // Compute overlap and correct positions immediately
    const overlap = (size1 + size2) * 0.5 - distance;
    if (overlap > 0) {
        // Separation vector
        const separationX = (dx / distance) * overlap * 0.5;
        const separationY = (dy / distance) * overlap * 0.5;
        
        // Update positions
        pos1.x += separationX;
        pos1.y += separationY;
        pos2.x -= separationX;
        pos2.y -= separationY;
    }

    // Keep a relatively small restitution
    const restitution = 0.35;
    
    // Compute mass (based on ball size with smaller differences)
    const mass1 = Math.sqrt(size1);
    const mass2 = Math.sqrt(size2);
    const totalMass = mass1 + mass2;
    
    // Compute impulse
    const impulse = -(1 + restitution) * (vel1.x * vel2.x + vel1.y * vel2.y) * (mass1 * mass2 / totalMass);
    
    // Velocity normalization function
    const normalizeVelocity = (vx: number, vy: number) => {
        'worklet';
        const speed = Math.sqrt(vx * vx + vy * vy);
        const targetSpeed = 2.5;  // lower target speed
        const minSpeed = 1.5;     // lower min speed
        const maxSpeed = 3.5;     // lower max speed
        
        if (speed < 0.1) return { x: 0, y: 0 };
        
        // If speed within range, keep as-is
        if (speed >= minSpeed && speed <= maxSpeed) {
            return { x: vx, y: vy };
        }
        
        // Otherwise scale to target speed
        const scale = targetSpeed / speed;
        return {
            x: vx * scale,
            y: vy * scale
        };
    };
    
    // Compute new velocities
    const newV1 = {
        x: vel1.x + (impulse * dx / mass1),
        y: vel1.y + (impulse * dy / mass1)
    };
    
    const newV2 = {
        x: vel2.x - (impulse * dx / mass2),
        y: vel2.y - (impulse * dy / mass2)
    };
    
    // Normalize both velocities
    const normalizedV1 = normalizeVelocity(newV1.x, newV1.y);
    const normalizedV2 = normalizeVelocity(newV2.x, newV2.y);
    
    return {
        v1: normalizedV1,
        v2: normalizedV2
    };
};

interface BallProps {
    index: number;
    size: number;
    initialPosition: { x: number; y: number };
    initialVelocity: { x: number; y: number };
    style: ViewStyle;
    allBalls: Array<{
        position: { value: { x: number; y: number } };
        velocity: { value: { x: number; y: number } };
        size: number;
    }>;
}

// Single ball component; follows Hooks rules
const Ball: React.FC<BallProps> = ({ index, size, initialPosition, initialVelocity, style, allBalls }) => {
    // Each ball owns its hooks; call them at top level
    const position = useSharedValue(initialPosition);
    const velocity = useSharedValue(initialVelocity);
    const glowPosition = useSharedValue({ x: 5, y: 5 });

    // Animated style hooks
    const animatedStyle = useAnimatedStyle(() => ({
        transform: [
            { translateX: position.value.x },
            { translateY: position.value.y }
        ]
    }));

    const animatedGlowStyle = useAnimatedStyle(() => ({
        top: `${glowPosition.value.y}%`,
        left: `${glowPosition.value.x}%`,
    }));

    // Animated reaction hook
    useAnimatedReaction(
        () => ({
            position: position.value,
            velocity: velocity.value
        }),
        (state) => {
            'worklet';
            const maxX = screenWidth - size;
            const maxY = screenHeight - size/2;

            // Reduce motion speed factor
            let newX = state.position.x + (state.velocity.x * 0.3);
            let newY = state.position.y + (state.velocity.y * 0.3);
            let newVelX = state.velocity.x;
            let newVelY = state.velocity.y;

            // Boundary collision handling
            if (newX <= 0) {
                newX = 0;
                newVelX = 2.5;
            } else if (newX >= maxX) {
                newX = maxX;
                newVelX = -2.5;
            }

            if (newY <= 0) {
                newY = 0;
                newVelY = 2.5;
            } else if (newY >= maxY) {
                newY = maxY;
                newVelY = -2.5;
            }

            // Ball-to-ball collision detection
            for (let i = 0; i < allBalls.length; i++) {
                if (i !== index) {
                    const otherBall = allBalls[i];

                    // Predict next frame position
                    const nextX = newX + newVelX * 0.3;
                    const nextY = newY + newVelY * 0.3;

                    // Check collisions at current and predicted positions
                    const currentCollision = checkCollision(
                        { x: newX, y: newY },
                        otherBall.position.value,
                        size,
                        otherBall.size
                    );

                    const predictedCollision = checkCollision(
                        { x: nextX, y: nextY },
                        otherBall.position.value,
                        size,
                        otherBall.size
                    );

                    if (currentCollision || predictedCollision) {
                        // Compute precise collision position
                        const dx = newX - otherBall.position.value.x;
                        const dy = newY - otherBall.position.value.y;
                        const distance = Math.sqrt(dx * dx + dy * dy);

                        // Compute ideal distance; add extra spacing for small balls
                        const radius1 = size * 0.5;
                        const radius2 = otherBall.size * 0.5;
                        const idealDistance = radius1 + radius2;

                        // If overlapping or about to, correct position immediately
                        if (distance < idealDistance) {
                            const angle = Math.atan2(dy, dx);

                            // Larger correction for small balls
                            const smallBallThreshold = 50;
                            const correctionFactor = (size < smallBallThreshold || otherBall.size < smallBallThreshold) ? 1.02 : 1.0;

                            // Compute new position to ensure full separation
                            newX = otherBall.position.value.x + Math.cos(angle) * idealDistance * correctionFactor;
                            newY = otherBall.position.value.y + Math.sin(angle) * idealDistance * correctionFactor;
                        }

                        // Compute new velocities
                        const newVelocities = resolveCollision(
                            { x: newX, y: newY },
                            otherBall.position.value,
                            { x: newVelX, y: newVelY },
                            otherBall.velocity.value,
                            size,
                            otherBall.size
                        );

                        newVelX = newVelocities.v1.x;
                        newVelY = newVelocities.v1.y;
                        otherBall.velocity.value = newVelocities.v2;
                    }
                }
            }

            // Update ball position and velocity
            position.value = {
                x: Math.max(0, Math.min(newX, maxX)),
                y: Math.max(0, Math.min(newY, maxY))
            };
            velocity.value = {
                x: newVelX,
                y: newVelY
            };

            // Update inner glow position
            const newGlowX = 5 + (newVelX * 2);
            const newGlowY = 5 + (newVelY * 2);

            glowPosition.value = {
                x: Math.max(3, Math.min(7, newGlowX)),
                y: Math.max(3, Math.min(7, newGlowY))
            };
        },
        [position.value, velocity.value]
    );

    // Update current ball reference in allBalls
    allBalls[index] = { position, velocity, size };

    const ballStyle: ViewStyle = {
        position: 'absolute',
        height: size,
        width: size,
        borderRadius: size * 0.5,
        backgroundColor: 'white',
        boxShadow: '0px 2px 6px rgba(0, 0, 0, 0.08)',
    };

    return (
        <Animated.View style={[styles.circlePosition, animatedStyle]}>
            <View style={[styles.circle, ballStyle, style]}>
                <View style={styles.gradientBase} />
                <Animated.View style={[styles.innerGlow, animatedGlowStyle]} />
                <View style={styles.highlight} />
            </View>
        </Animated.View>
    );
};

interface BouncingBallsProps {
    amount: number;
    minSpeed: number;
    maxSpeed: number;
    minSize: number;
    maxSize: number;
    styles: ViewStyle[]; // Style types can be defined more specifically
}

function BouncingBalls(props: BouncingBallsProps) {
    const {
        amount,
        minSpeed,
        maxSpeed,
        minSize,
        maxSize,
        styles: ballStyles,
    } = props;

    // useMemo to generate initial configs; avoid regenerating on each render
    const ballConfigs = useMemo(() => {
        return Array(amount).fill(0).map(() => ({
            size: getRangeFromMinToMax(minSize, maxSize),
            initialPosition: {
                x: getRangeFromMinToMax(0, screenWidth),
                y: getRangeFromMinToMax(0, screenHeight)
            },
            initialVelocity: {
                x: getInitialSpeed(minSpeed, maxSpeed),
                y: getInitialSpeed(minSpeed, maxSpeed)
            },
            style: ballStyles[Math.floor(Math.random() * ballStyles.length)]
        }));
    }, [amount, minSpeed, maxSpeed, minSize, maxSize, ballStyles]);

    // Create a ref to store all balls' states for collision checks
    const allBalls = useRef<Array<{
        position: { value: { x: number; y: number } };
        velocity: { value: { x: number; y: number } };
        size: number;
    }>>(new Array(amount));

    return (
        <View style={styles.container}>
            {ballConfigs.map((config, index) => (
                <Ball
                    key={index}
                    index={index}
                    size={config.size}
                    initialPosition={config.initialPosition}
                    initialVelocity={config.initialVelocity}
                    style={config.style}
                    allBalls={allBalls.current}
                />
            ))}
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        position: 'absolute',
        left: 0,
        top: 0,
        right: 0,
        bottom: 0,
        width: screenWidth,
        height: screenHeight,
        overflow: 'hidden',
    },
    circle: {
        position: 'absolute',
        overflow: 'hidden',
    },
    gradientBase: {
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: 'rgba(0, 0, 0, 0.01)', // Lighter base gradient
    },
    innerGlow: {
        position: 'absolute',
        width: '90%',
        height: '90%',
        borderRadius: 999,
        backgroundColor: 'rgba(255, 255, 255, 0.05)', // Lighter inner glow
    },
    highlight: {
        position: 'absolute',
        top: '8%',
        left: '12%',
        width: '45%',
        height: '45%',
        borderRadius: 999,
        backgroundColor: 'rgba(255, 255, 255, 0.25)', // Keep highlight effect
    },
    circlePosition: {
        position: 'absolute',
        left: 0,
        top: 0,
    },
});

export default BouncingBalls;
