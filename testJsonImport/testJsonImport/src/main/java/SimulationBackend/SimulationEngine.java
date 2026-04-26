package SimulationBackend;

import org.example.DataModel.JunctionNode;
import java.util.ArrayList;
import java.util.Random;

public class SimulationEngine {
    ArrayList<JunctionNode> nodes;
    double spawnRate;
    ArrayList<JunctionNode> entryNodes;
    PathCalculation pathCalculator;
    ArrayList<Car> cars;
    double deltaTime;
    private double spawnAccumulator = 0.0;

    public SimulationEngine(ArrayList<JunctionNode> nodes, double rate, int initialCars, double simulationTick) {
        this.nodes = nodes;
        this.spawnRate = rate;
        this.deltaTime = simulationTick;
        this.entryNodes = EntryNodes(nodes);
        this.pathCalculator = new PathCalculation(nodes);
        this.cars = spawnInitials(initialCars, nodes, this.pathCalculator);
    }

    private ArrayList<JunctionNode> EntryNodes(ArrayList<JunctionNode> nodes){
        ArrayList<JunctionNode> entries = new ArrayList<>();
        for (JunctionNode node : nodes) {
            if (node.getOutgoingNodes().size() == 1) {
                entries.add(node);
            }
        }
        return entries;
    }

    private ArrayList<Car> spawnInitials(int number, ArrayList<JunctionNode> nodes, PathCalculation pathCalculator) {
        ArrayList<Car> initialCars = new ArrayList<>();
        Random random = new Random();
        if (nodes.isEmpty()) return initialCars;
        for (int i = 0; i < number; i++) {
            JunctionNode start = nodes.get(random.nextInt(nodes.size()));
            JunctionNode end = nodes.get(random.nextInt(nodes.size()));
            if (start.equals(end)) {
                i--;
                continue;
            }
            ArrayList<JunctionNode> route = pathCalculator.CalculatePath(start, end);
            if (route.size() > 1) {
                int acc = random.nextInt(5) + 1; //przyśpieszenie
                initialCars.add(new Car(50, route, acc));
            } else {
                i--;
            }
        }
        return initialCars;
    }

    public void updateSimulation() {
        //TODO Aktualizacja stanu świateł
        spawnAccumulator += this.deltaTime;
        if (spawnAccumulator >= spawnRate) {
            spawnNewVehicle();
            spawnAccumulator %= spawnRate;
        }

        for (int i = cars.size() - 1; i >= 0; i--) {
            Car car = cars.get(i);
            car.move(this.deltaTime, this.cars);

            if (car.hasFinished()) {
                cars.remove(i);
            }
        }
    }
        //TODO Wysłanie danych do frontu


    private void spawnNewVehicle() {
        if (entryNodes.isEmpty() || nodes.isEmpty()) return;
        Random random = new Random();
        JunctionNode start = entryNodes.get(random.nextInt(entryNodes.size()));
        JunctionNode end = entryNodes.get(random.nextInt(entryNodes.size()));

        if (start.equals(end)) return;

        ArrayList<JunctionNode> route = pathCalculator.CalculatePath(start, end);

        if (route.size() > 1) {
            int randomAcc = random.nextInt(5) + 1;
            cars.add(new Car(50, route, randomAcc));
        }
    }

    public void run(int Ticks) {
        for(int i = 0; i<Ticks; i++) {
            updateSimulation();
        }
    }
}
