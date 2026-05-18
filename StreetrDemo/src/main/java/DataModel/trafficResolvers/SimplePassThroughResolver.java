package DataModel.trafficResolvers;

import SimulationBackend.Car;

public class SimplePassThroughResolver implements TrafficResolver{
    @Override
    public boolean canCarPass(Car car) {
        return true;
    }
    //zwykle łączenie dwóch odcinków drogi

    @Override
    public void update() {
    }
}
