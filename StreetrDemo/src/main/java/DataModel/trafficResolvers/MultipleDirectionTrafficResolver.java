package DataModel.trafficResolvers;

import SimulationBackend.Car;

public class MultipleDirectionTrafficResolver implements TrafficResolver{
    @Override
    public boolean canCarPass(Car car) {
        return false;
    }

    @Override
    public void update() {
    }
}
