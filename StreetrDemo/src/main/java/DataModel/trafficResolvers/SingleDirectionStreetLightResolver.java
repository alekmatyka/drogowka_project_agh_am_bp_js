package DataModel.trafficResolvers;

import DataModel.JunctionNode;
import DataModel.LightPhase;
import SimulationBackend.Car;
import org.locationtech.jts.geom.Coordinate;

import java.util.ArrayList;
import java.util.List;

public class SingleDirectionStreetLightResolver implements LightsTrafficResolver{

    private JunctionNode node;
    private int greenTime;
    private int redTime;

    private int tick = 0;

    private boolean isGroup = false;

    private int cureentPhaseIndex = 0;

    private int phasesCount;
    private boolean greenLight = false;

    List<LightPhase> phases = new ArrayList<>();

    public SingleDirectionStreetLightResolver(JunctionNode node, int greenTime, int redTime) {
        this.node = node;
        this.greenTime = greenTime;
        this.redTime = redTime;
        this.phases.add(new LightPhase(
                greenTime,
                true
        ));
        this.phases.add(new LightPhase(
                redTime,
                false
        ));
        this.phasesCount = 2;
    }

    @Override
    public boolean canCarPass(Car car) {
        return phases.get(cureentPhaseIndex).isGreen();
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
        if(tick >= phases.get(cureentPhaseIndex).getDuration()){
            tick = 0;
            cureentPhaseIndex = (cureentPhaseIndex +1) % phasesCount;
//            System.out.println("switching phase: " + canCarPass(null));
        }

    }

    @Override
    public List<Coordinate> getGreenDirections() {
        //po prostu przychodzące do nodea gdy zielone
        if(phases.get(cureentPhaseIndex).isGreen()) {
            return node.getIngoingNodes().stream().map(JunctionNode::getCoordinate).toList();
        }
        else{
            return List.of();
        }
    }

    @Override
    public TrafficResolverType getType() {
        return TrafficResolverType.LIGHTS_SINGLE;
    }


    @Override
    public void clearPhases(){
        this.phases.clear();
        this.phasesCount = 0;
    }

    public void addPhase(LightPhase phase){
        this.phases.add(phase);
        //etapy cyklu faz są w liczebności parzystej
        if(this.phases.size() % 2 == 0) this.phasesCount = phases.size();

    }

    public void setGroup(boolean group) {
        isGroup = group;
    }

    @Override
    public boolean isGroup() {
        return isGroup;
    }

    @Override
    public JunctionNode getNode() {
        return this.node;
    }
}
