package DataModel.trafficResolvers;

import SimulationBackend.Car;

public class SingleDirectionStreetLightResolver implements TrafficResolver{
    @Override
    public boolean canCarPass(Car car) {
        return false;
    }
}
