package SimulationBackend.cars;

import DataModel.JunctionNode;
import SimulationBackend.Car;

import java.util.ArrayList;

public class Tank extends Car {
    public Tank(double speedKmH, ArrayList<JunctionNode> path, int accelerationRate, int id, double multi) {
        super(speedKmH, path, (int)(accelerationRate * 0.5), id, multi * 0.5);
        this.length = 10;
        this.safeDistance = 10;
    }
}
