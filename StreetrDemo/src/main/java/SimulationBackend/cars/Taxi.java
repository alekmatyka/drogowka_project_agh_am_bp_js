package SimulationBackend.cars;

import DataModel.JunctionNode;
import SimulationBackend.Car;

import java.util.ArrayList;

public class Taxi extends Car {
    public Taxi(double speedKmH, ArrayList<JunctionNode> path, int accelerationRate, int id, double multi) {
        super(speedKmH, path, (int)(accelerationRate * 1.5), id, multi * 1.25);
        this.safeDistance = 2;
    }
}
