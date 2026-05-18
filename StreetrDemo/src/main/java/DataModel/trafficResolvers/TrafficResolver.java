package DataModel.trafficResolvers;

import SimulationBackend.Car;

public interface TrafficResolver {

    boolean canCarPass(Car car);

    void update();
}
