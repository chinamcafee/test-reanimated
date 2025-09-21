import { StyleSheet, View } from 'react-native';
import BouncingBalls from './bouncingBall';

export default function App() {
  return (
    <View style={styles.container}>
      <BouncingBalls
        amount={13}
        minSpeed={150}
        maxSpeed={200}
        minSize={40}
        maxSize={100}
        styles={[
          { backgroundColor: '#43b2fc20' },
          { backgroundColor: '#fcabcc3C' },
          // { backgroundColor: '#43b2fc80' },
          // { backgroundColor: '#fcabccDD' },
          // { backgroundColor: '#43b2fc' },
          // { backgroundColor: '#fcabcc' },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
