package DataModel.trafficResolvers;

import DataModel.JunctionNode;
import SimulationBackend.Car;

public class RightHandResolver implements TrafficResolver{
    private JunctionNode node;

    public RightHandResolver(JunctionNode node) {
        this.node = node;
    }

    @Override
    public boolean canCarPass(Car car) {
        return false;
    }
}
