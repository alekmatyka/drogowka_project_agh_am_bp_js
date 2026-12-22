package Events;

import DataModel.JunctionNode;

import java.util.ArrayList;
import java.util.List;

public class RoadCloseEvent extends Event{

    List<JunctionNode> closedNodes;

    public RoadCloseEvent(int time, List<JunctionNode> toClose){
        super(time);
        closedNodes = toClose;
    }

    public List<JunctionNode> getClosedNodes() {
        return closedNodes;
    }
}
