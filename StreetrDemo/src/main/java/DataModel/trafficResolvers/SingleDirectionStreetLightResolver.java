package DataModel.trafficResolvers;

import DataModel.JunctionNode;
import SimulationBackend.Car;
import org.locationtech.jts.geom.Coordinate;

import java.util.List;

public class SingleDirectionStreetLightResolver implements TrafficResolver{

    private JunctionNode node;
    private int greenTime;
    private int redTime;

    private int tick = 0;
    private boolean greenLight = false;

    public SingleDirectionStreetLightResolver(JunctionNode node, int greenTime, int redTime) {
        this.node = node;
        this.greenTime = greenTime;
        this.redTime = redTime;
    }

    @Override
    public boolean canCarPass(Car car) {
        return greenLight;
    }

    public void setGreenTime(int greenTime) {
        this.greenTime = greenTime;
    }

    public void setRedTime(int redTime) {
        this.redTime = redTime;
    }

    @Override
    public void update() {
        tick++;
        if(greenLight){
            if(tick>greenTime){
                tick = 0;
                greenLight = false;
            }
        } else {
            if(tick>redTime){
                tick = 0;
                greenLight = true;
            }
        }
    }

    @Override
    public List<Coordinate> getGreenDirections() {
        //po prostu przychodzące do nodea gdy zielone
        if(greenLight) {
            return node.getIngoingNodes().stream().map(JunctionNode::getCoordinate).toList();
        }
        else{
            return List.of();
        }
    }
}
